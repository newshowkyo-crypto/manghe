// wallet.js — MX 双池唯一资金入口（任务卡 J15 / M2 / 红线 A1）
// balance_mx：不可提池（充值/赠送/佣金/活动奖，MXN 分）
// prize_cash：可提池（仅回收入账；唯一扣减出口 = cashout）
// 铁律：本文件之外禁止出现对 member.balance_mx / prize_cash 的裸 UPDATE（tests/wallet.test.js 扫描断言）
// legacy member.balance（元语义）不归本文件管——V6MAX 旧玩法冻结不动

const POOLS = {
  // D04：game_refund = 玩法流局/解散退款专用（BR/PVP），不虚增 deposit 充值对账口径
  balance: { column: 'balance_mx', creditSources: ['deposit', 'campaign_bonus', 'commission', 'campaign_grant', 'welcome', 'pwa_install', 'cash_direct_recycle_rebate', 'game_refund'], debitSources: ['fair_open'] },
  prize_cash: { column: 'prize_cash', creditSources: ['recycle', 'cashout_refund', 'br_pool'], debitSources: ['cashout'] },
};

function resolvePool(pool) {
  const def = POOLS[pool];
  if (!def) {
    const e = new Error(`FORBIDDEN_POOL: 未知资金池 ${pool}`);
    e.code = 'FORBIDDEN_POOL';
    e.businessCode = 422;
    throw e;
  }
  return def;
}

function assertAmount(amountFen) {
  if (!Number.isInteger(amountFen) || amountFen <= 0) {
    const e = new Error('ERR_AMOUNT: 金额须为正整数（MXN 分）');
    e.code = 'ERR_AMOUNT';
    e.businessCode = 422;
    throw e;
  }
}

/**
 * 入账
 * @param pool 'balance' | 'prize_cash'
 * @param source 资金来源标识（deposit/campaign_bonus/recycle/commission/...）
 * @returns 新余额（分）
 */
function credit(db, memberId, amountFen, pool, source, bizRef) {
  assertAmount(amountFen);
  const def = resolvePool(pool);
  if (!def.creditSources.includes(source)) {
    const e = new Error(`FORBIDDEN_POOL_SOURCE: ${pool} 池不允许来源 ${source}`);
    e.code = 'FORBIDDEN_POOL_SOURCE';
    e.businessCode = 422;
    throw e;
  }
  const row = db.prepare(`UPDATE member SET ${def.column} = ${def.column} + ?, updated_at = datetime('now') WHERE id = ?`)
    .run(amountFen, memberId);
  if (!row.changes) {
    const e = new Error('ERR_MEMBER_NOT_FOUND');
    e.code = 'ERR_MEMBER_NOT_FOUND';
    e.businessCode = 404;
    throw e;
  }
  return db.prepare(`SELECT ${def.column} v FROM member WHERE id = ?`).get(memberId).v;
}

/** 扣账（条件扣减，余额不足抛 422） */
function debit(db, memberId, amountFen, pool, source, bizRef) {
  assertAmount(amountFen);
  const def = resolvePool(pool);
  if (!def.debitSources.includes(source)) {
    const e = new Error(`FORBIDDEN_POOL_SOURCE: ${pool} 池不允许来源 ${source}`);
    e.code = 'FORBIDDEN_POOL_SOURCE';
    e.businessCode = 422;
    throw e;
  }
  const row = db.prepare(`UPDATE member SET ${def.column} = ${def.column} - ?, updated_at = datetime('now') WHERE id = ? AND ${def.column} >= ?`)
    .run(amountFen, memberId, amountFen);
  if (!row.changes) {
    const e = new Error('ERR_INSUFFICIENT_BALANCE');
    e.code = 'ERR_INSUFFICIENT_BALANCE';
    e.businessCode = 422;
    throw e;
  }
  return db.prepare(`SELECT ${def.column} v FROM member WHERE id = ?`).get(memberId).v;
}

/** 读取（分） */
function getBalances(db, memberId) {
  const m = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = ?').get(memberId);
  if (!m) return null;
  return { balance: m.balance_mx, prize_cash: m.prize_cash };
}

module.exports = { credit, debit, getBalances, POOLS };
