/**
 * 管理后台运营操作：对账、手动仲裁、批量补偿
 * R24-P0-01: 资金/流水/幂等/审计必须同事务或完整可恢复协议
 */
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const { toCents, fromCents } = require('../lib/money');
const crypto = require('crypto');

const router = express.Router();

// 为运营操作添加 table 参数以兼容 requirePermission
router.use((req, res, next) => {
  req.params = req.params || {};
  req.params.table = req.params.table || 'member';
  next();
});

/**
 * 生成规范化业务摘要
 */
function makeBusinessHash(action, body) {
  const normalized = JSON.stringify({
    action,
    member_id: body.member_id,
    member_ids: body.member_ids,
    amount: body.amount,
    reason: body.reason,
    type: body.type,
  }, Object.keys(body).sort());
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * 验证 request_id 格式
 */
function validateRequestId(requestId) {
  if (!requestId || typeof requestId !== 'string') return false;
  return /^[a-zA-Z0-9_-]{1,128}$/.test(requestId);
}

/**
 * 验证成员ID（严格正整数）
 */
function validateMemberId(id) {
  return Number.isInteger(id) && id > 0;
}

/**
 * 对账：检查余额与流水一致性
 */
router.get('/reconciliation', adminAuth, requirePermission('list'), audit('reconciliation'), (req, res) => {
  const db = getDB();
  try {
    const members = db.prepare('SELECT id, mobile, balance FROM member ORDER BY id').all();
    
    const issues = [];
    let checked = 0;
    
    for (const member of members) {
      checked++;
      const logs = db.prepare(`
        SELECT COALESCE(SUM(amount), 0) as total 
        FROM money_log 
        WHERE member_id = ?
      `).get(member.id);
      
      const logTotal = logs.total || 0;
      
      if (Math.abs(member.balance - logTotal) > 1) {
        issues.push({
          member_id: member.id,
          mobile: member.mobile,
          current_balance: member.balance,
          log_total: logTotal,
          diff: member.balance - logTotal
        });
      }
    }
    
    res.json({
      code: 200,
      msg: 'success',
      data: { checked, issue_count: issues.length, issues: issues.slice(0, 100) }
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

/**
 * 手动仲裁：调整会员余额
 * R24-P0-01: 幂等——同号同参重放原结果，变参 409，资金/流水/幂等同事务
 */
router.post('/arbitrate', adminAuth, requirePermission('update'), audit('arbitrate'), (req, res) => {
  const db = getDB();
  try {
    const { member_id, amount, reason, type = 'adjust', request_id } = req.body;
    
    if (!validateMemberId(member_id)) return res.json({ code: 400, msg: '会员ID必须为正整数', data: null });
    if (!amount || amount === 0) return res.json({ code: 400, msg: '调整金额不能为0', data: null });
    if (!reason || reason.length < 5) return res.json({ code: 400, msg: '请填写调整原因（至少5个字）', data: null });
    if (!validateRequestId(request_id)) return res.json({ code: 400, msg: 'request_id 格式不合法', data: null });
    
    const member = db.prepare('SELECT id, mobile, balance, currency_code FROM member WHERE id = ?').get(member_id);
    if (!member) return res.json({ code: 404, msg: '会员不存在', data: null });
    
    const currency = String(member.currency_code || 'CNY').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      return res.json({ code: 400, msg: '会员币种不合法', data: null });
    }
    
    const businessHash = makeBusinessHash('arbitrate', req.body);
    
    // 检查幂等记录（同号同参）
    const existing = db.prepare(`
      SELECT result_json FROM funds_idempotency 
      WHERE principal = ? AND action = 'arbitrate' AND request_id = ? AND business_hash = ?
    `).get(String(member_id), request_id, businessHash);
    
    if (existing) {
      return res.json({ code: 200, msg: 'success', data: JSON.parse(existing.result_json), idempotent: true });
    }
    
    // 检查同号变参（409）
    const conflict = db.prepare(`
      SELECT 1 FROM funds_idempotency 
      WHERE principal = ? AND action = 'arbitrate' AND request_id = ?
    `).get(String(member_id), request_id);
    
    if (conflict) {
      return res.json({ code: 409, msg: '请求号已存在但业务摘要不同', data: null });
    }
    
    const { toCents } = require('../lib/money');
    const adjustAmount = toCents(amount, currency);
    const beforeBal = member.balance;
    const afterBal = beforeBal + adjustAmount;
    
    if (afterBal < 0) {
      return res.json({ code: 400, msg: '调整后余额不能为负', data: null });
    }
    
    // R24-P0-01: 资金/流水/幂等在同一事务
    const result = db.transaction(() => {
      db.prepare('UPDATE member SET balance = ? WHERE id = ?').run(afterBal, member_id);
      
      const refNo = `ARB${Date.now()}`;
      db.prepare(`
        INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(member_id, `admin_${type}`, adjustAmount, beforeBal, afterBal, reason, refNo);
      
      const resultData = { member_id, currency, before_balance: beforeBal, after_balance: afterBal, adjust_amount: adjustAmount, ref_no: refNo };
      db.prepare(`
        INSERT INTO funds_idempotency (request_id, principal, action, business_hash, result_json)
        VALUES (?, ?, 'arbitrate', ?, ?)
      `).run(request_id, String(member_id), businessHash, JSON.stringify(resultData));
      
      return resultData;
    })();
    
    res.json({ code: 200, msg: '调整成功', data: result });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

/**
 * 批量补偿：为多个会员发放补偿
 * R24-P0-01: 整个批次一个事务，资金/流水/幂等同事务；失败项 SAVEPOINT 回滚
 */
router.post('/batch_compensate', adminAuth, requirePermission('update'), audit('batch_compensate'), (req, res) => {
  const db = getDB();
  try {
    const { member_ids, amount, reason, request_id } = req.body;
    
    if (!Array.isArray(member_ids) || member_ids.length === 0) {
      return res.json({ code: 400, msg: '会员ID列表不能为空', data: null });
    }
    if (!amount || amount <= 0) {
      return res.json({ code: 400, msg: '补偿金额必须大于0', data: null });
    }
    if (!reason || reason.length < 5) {
      return res.json({ code: 400, msg: '请填写补偿原因（至少5个字）', data: null });
    }
    if (!validateRequestId(request_id)) return res.json({ code: 400, msg: 'request_id 格式不合法', data: null });
    
    // 验证所有成员ID
    for (const id of member_ids) {
      if (!validateMemberId(id)) {
        return res.json({ code: 400, msg: '会员ID必须为正整数', data: null });
      }
    }
    
    // 成员去重
    const uniqueIds = [...new Set(member_ids)];
    const businessHash = makeBusinessHash('batch_compensate', { ...req.body, member_ids: uniqueIds });
    
    // 检查批次幂等
    const existing = db.prepare(`
      SELECT result_json FROM funds_idempotency 
      WHERE principal = 'batch' AND action = 'batch_compensate' AND request_id = ? AND business_hash = ?
    `).get(request_id, businessHash);
    
    if (existing) {
      return res.json({ code: 200, msg: 'success', data: JSON.parse(existing.result_json), idempotent: true });
    }
    
    // 检查同号变参（409）
    const conflict = db.prepare(`
      SELECT 1 FROM funds_idempotency 
      WHERE principal = 'batch' AND action = 'batch_compensate' AND request_id = ?
    `).get(request_id);
    
    if (conflict) {
      return res.json({ code: 409, msg: '请求号已存在但业务摘要不同', data: null });
    }
    
    // R24-P0-01: 整个批次一个事务
    const result = db.transaction(() => {
      const results = [];
      const errors = [];
      
      for (const memberId of uniqueIds) {
        // 内部生成 SAVEPOINT 标识符（不插值外部ID）
        const savepoint = `comp_${memberId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        try {
          db.exec(`SAVEPOINT ${savepoint}`);
          
          const member = db.prepare('SELECT id, balance, currency_code FROM member WHERE id = ?').get(memberId);
          if (!member) {
            throw new Error('会员不存在');
          }
          
          const currency = String(member.currency_code || 'CNY').trim().toUpperCase();
          if (!/^[A-Z]{3}$/.test(currency)) {
            throw new Error('会员币种不合法');
          }
          
          const { toCents } = require('../lib/money');
          const compensateAmount = toCents(amount, currency);
          const beforeBal = member.balance;
          const afterBal = beforeBal + compensateAmount;
          
          db.prepare('UPDATE member SET balance = ? WHERE id = ?').run(afterBal, memberId);
          db.prepare(`
            INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
          `).run(memberId, 'admin_compensation', compensateAmount, beforeBal, afterBal, reason, `COMP${Date.now()}_${memberId}`);
          
          db.exec(`RELEASE ${savepoint}`);
          results.push({ member_id: memberId, currency, before_balance: beforeBal, after_balance: afterBal });
        } catch (e) {
          try { db.exec(`ROLLBACK TO ${savepoint}`); } catch (_) {}
          try { db.exec(`RELEASE ${savepoint}`); } catch (_) {}
          errors.push({ member_id: memberId, error: e.message });
        }
      }
      
      const resultData = { success: results, errors };
      
      // R24-P0-01: 幂等记录与资金操作同事务
      db.prepare(`
        INSERT INTO funds_idempotency (request_id, principal, action, business_hash, result_json)
        VALUES (?, 'batch', 'batch_compensate', ?, ?)
      `).run(request_id, businessHash, JSON.stringify(resultData));
      
      return resultData;
    })();
    
    res.json({
      code: 200,
      msg: `成功 ${result.success.length} 个，失败 ${result.errors.length} 个`,
      data: result
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

/**
 * 获取对账/仲裁统计
 */
router.get('/stats', adminAuth, requirePermission('list'), (req, res) => {
  const db = getDB();
  try {
    const memberCount = db.prepare('SELECT COUNT(*) as cnt FROM member').get().cnt;
    const totalBalance = db.prepare('SELECT COALESCE(SUM(balance), 0) as total FROM member').get().total;
    const todayLogs = db.prepare(`
      SELECT COUNT(*) as cnt, COALESCE(SUM(amount), 0) as total
      FROM money_log
      WHERE created_at >= date('now')
    `).get();
    const todayRecharge = db.prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) as total
      FROM payment_log
      WHERE payment_status = 'paid' AND verified_at >= date('now')
    `).get();
    const todayWithdraw = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM withdrawal
      WHERE status = 2 AND applied_at >= date('now')
    `).get();
    
    res.json({
      code: 200,
      msg: 'success',
      data: {
        member_count: memberCount,
        total_balance: totalBalance,
        today_logs: todayLogs.cnt,
        today_log_amount: todayLogs.total,
        today_recharge: todayRecharge.total,
        today_withdraw: todayWithdraw.total
      }
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

module.exports = router;
