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
 * 对账（N50 / G-77）：identity 复用 N46 的恒等式对账函数；checks 为有记录可查的核对项
 */
router.get('/reconciliation', adminAuth, requirePermission('list'), audit('reconciliation'), (req, res) => {
  const db = getDB();
  try {
    const identity = require('../lib/wallet-ledger').checkIdentity(db, { limit: 100 });

    const checks = [];
    // paid_order_missing_txn：paid 却没有 provider_txn_id 或 paid_at 的充值单
    const q1 = db.prepare(`SELECT pay_id, member_id FROM mxpay_order WHERE status = 'paid' AND (provider_txn_id IS NULL OR paid_at IS NULL) LIMIT 20`).all();
    checks.push({ name: 'paid_order_missing_txn', count: q1.length, sample: q1 });
    // negative_balance：任一池余额为负的会员
    const q2 = db.prepare('SELECT id, balance_mx, prize_cash FROM member WHERE balance_mx < 0 OR prize_cash < 0 LIMIT 20').all();
    checks.push({ name: 'negative_balance', count: q2.length, sample: q2 });
    // paid_cashout_missing_ref：已打款却没有 spei_ref 的出金单
    const q3 = db.prepare(`SELECT cashout_id, member_id FROM cashout WHERE status = 'paid' AND (spei_ref IS NULL OR spei_ref = '') LIMIT 20`).all();
    checks.push({ name: 'paid_cashout_missing_ref', count: q3.length, sample: q3 });
    // cashout_stuck_approved：置为 approved 超过 24 小时仍未打款
    const q4 = db.prepare(`SELECT cashout_id, member_id FROM cashout WHERE status = 'approved' AND updated_at < datetime('now', '-24 hours') LIMIT 20`).all();
    checks.push({ name: 'cashout_stuck_approved', count: q4.length, sample: q4 });

    res.json({
      code: 200,
      msg: 'success',
      data: { identity, checks }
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
 * 获取对账/仲裁统计（N50 / G-77：流水口径；两池余额按会员币种分列；当日按墨西哥城日界）
 */
router.get('/stats', adminAuth, requirePermission('list'), (req, res) => {
  const db = getDB();
  try {
    const dayStart = new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10) + ' 06:00:00';
    const memberCount = db.prepare('SELECT COUNT(*) as cnt FROM member').get().cnt;
    const totals = (source, todayOnly) => {
      const sinceSql = todayOnly ? 'AND l.created_at >= ?' : '';
      const rows = db.prepare(`
        SELECT m.currency_code AS currency,
          SUM(CASE WHEN l.direction = 'credit' THEN l.amount_cents ELSE -l.amount_cents END) AS total
        FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
        WHERE l.source = ? ${sinceSql}
        GROUP BY m.currency_code`).all(source, ...(todayOnly ? [dayStart] : []));
      const out = {};
      for (const r of rows) out[r.currency || 'MXN'] = r.total || 0;
      return out;
    };
    const balanceRows = db.prepare(`
      SELECT m.currency_code AS currency, SUM(m.balance_mx) AS balance_total, SUM(m.prize_cash) AS prize_total
      FROM member m GROUP BY m.currency_code`).all();
    const balanceTotal = {}; const prizeCashTotal = {};
    for (const r of balanceRows) { balanceTotal[r.currency || 'MXN'] = r.balance_total || 0; prizeCashTotal[r.currency || 'MXN'] = r.prize_total || 0; }

    res.json({
      code: 200,
      msg: 'success',
      data: {
        member_count: memberCount,
        balance_total_by_currency: balanceTotal,
        prize_cash_total_by_currency: prizeCashTotal,
        today_deposit_by_currency: totals('deposit', true),
        today_recycle_by_currency: totals('recycle', true),
        today_cashout_by_currency: totals('cashout', true)
      }
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

module.exports = router;
