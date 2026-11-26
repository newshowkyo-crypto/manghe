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
// ==================== 调账/补偿（LOOP-K N02：旧调账写冻结字段，G-22 关停；合规补发入口见 admin-mx /admin/wallet_grant，N05） ====================
router.post('/arbitrate', adminAuth, audit('arbitrate'), require('../lib/feature-retired').featureRetired);
router.post('/batch_compensate', adminAuth, audit('batch_compensate'), require('../lib/feature-retired').featureRetired);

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

    res.json({
      code: 200,
      msg: 'success',
      data: {
        member_count: memberCount,
        total_balance: totalBalance,
        today_logs: todayLogs.cnt,
        today_log_amount: todayLogs.total,
        today_recharge: todayRecharge.total
      }
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

module.exports = router;
