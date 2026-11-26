// wallet.js — MX 双池唯一资金入口（任务卡 J15 / M2 / 红线 A1）
// balance_mx：不可提池（充值/赠送/佣金/活动奖，MXN 分）
// prize_cash：可提池（仅回收入账；唯一扣减出口 = cashout）
// 铁律：本文件之外禁止出现对 member.balance_mx / prize_cash 的裸 UPDATE（tests/wallet.test.js 扫描断言）
// legacy member.balance（元语义）不归本文件管——V6MAX 旧玩法冻结不动
// LOOP-K N05（G-77）：credit/debit 在改余额的同一事务里写 mx_wallet_ledger 流水（无「不记流水」开关）

const POOLS = {
  // D04：game_refund = 玩法流局/解散退款专用（BR/PVP），不虚增 deposit 充值对账口径
  // N05 来源对账：campaign_bonus/welcome/pwa_install/cash_direct_recycle_rebate 全仓库无调用方，删除；新增 admin_grant（G-27）
  balance: { column: 'balance_mx', creditSources: ['deposit', 'commission', 'campaign_grant', 'game_refund', 'admin_grant', 'shipping_refund'], debitSources: ['fair_open', 'shipping_fee'] },
  prize_cash: { column: 'prize_cash', creditSources: ['recycle', 'cashout_refund', 'br_pool'], debitSources: ['cashout'] },
};

function resolvePool(pool) {
  const def = POOLS[pool];
  if (!def) {
    const e = new Error(`FORBIDDEN_POOL: pool de fondos desconocido ${pool}`);
    e.code = 'FORBIDDEN_POOL';
    e.businessCode = 422;
    throw e;
  }
  return def;
}

function assertAmount(amountFen) {
  if (!Number.isInteger(amountFen) || amountFen <= 0) {
    const e = new Error('ERR_AMOUNT: el monto debe ser un entero positivo (centavos MXN)');
    e.code = 'ERR_AMOUNT';
    e.businessCode = 422;
    throw e;
  }
}

/** 可选尾参数：只接受 requestKey / meta 两个键（G-77：没有跳过流水的口子） */
function assertOptions(opts) {
  if (opts === undefined) return {};
  if (opts === null || typeof opts !== 'object' || Array.isArray(opts)) {
    const e = new Error('ERR_WALLET_OPTS: el último parámetro debe ser { requestKey, meta }');
    e.code = 'ERR_WALLET_OPTS';
    e.businessCode = 422;
    throw e;
  }
  for (const k of Object.keys(opts)) {
    if (k !== 'requestKey' && k !== 'meta') {
      const e = new Error(`ERR_WALLET_OPTS: parámetro final desconocido ${k}`);
      e.code = 'ERR_WALLET_OPTS';
      e.businessCode = 422;
      throw e;
    }
  }
  return opts;
}

/**
 * 入账（同一事务里改余额 + 写流水）
 * @param pool 'balance' | 'prize_cash'
 * @param source 资金来源标识（须在 POOLS[pool].creditSources 内）
 * @param opts 可选 { requestKey, meta }：requestKey 作流水幂等键（重复整笔被拒 409），meta 序列化进 meta_json
 * @returns 新余额（分）
 */
function credit(db, memberId, amountFen, pool, source, bizRef, opts) {
  assertAmount(amountFen);
  const def = resolvePool(pool);
  if (!def.creditSources.includes(source)) {
    const e = new Error(`FORBIDDEN_POOL_SOURCE: el pool ${pool} no permite la fuente ${source}`);
    e.code = 'FORBIDDEN_POOL_SOURCE';
    e.businessCode = 422;
    throw e;
  }
  const { requestKey, meta } = assertOptions(opts);
  const tx = db.transaction(() => {
    const row = db.prepare(`UPDATE member SET ${def.column} = ${def.column} + ?, updated_at = datetime('now') WHERE id = ?`)
      .run(amountFen, memberId);
    if (!row.changes) {
      const e = new Error('ERR_MEMBER_NOT_FOUND');
      e.code = 'ERR_MEMBER_NOT_FOUND';
      e.businessCode = 404;
      throw e;
    }
    const after = db.prepare(`SELECT ${def.column} v FROM member WHERE id = ?`).get(memberId).v;
    writeLedger(db, memberId, pool, 'credit', amountFen, source, bizRef, requestKey, after, meta);
    return after;
  });
  return tx.immediate();
}

/** 扣账（条件扣减，余额不足抛 422；同一事务写流水） */
function debit(db, memberId, amountFen, pool, source, bizRef, opts) {
  assertAmount(amountFen);
  const def = resolvePool(pool);
  if (!def.debitSources.includes(source)) {
    const e = new Error(`FORBIDDEN_POOL_SOURCE: el pool ${pool} no permite la fuente ${source}`);
    e.code = 'FORBIDDEN_POOL_SOURCE';
    e.businessCode = 422;
    throw e;
  }
  const { requestKey, meta } = assertOptions(opts);
  const tx = db.transaction(() => {
    const row = db.prepare(`UPDATE member SET ${def.column} = ${def.column} - ?, updated_at = datetime('now') WHERE id = ? AND ${def.column} >= ?`)
      .run(amountFen, memberId, amountFen);
    if (!row.changes) {
      const e = new Error('ERR_INSUFFICIENT_BALANCE');
      e.code = 'ERR_INSUFFICIENT_BALANCE';
      e.businessCode = 422;
      throw e;
    }
    const after = db.prepare(`SELECT ${def.column} v FROM member WHERE id = ?`).get(memberId).v;
    writeLedger(db, memberId, pool, 'debit', amountFen, source, bizRef, requestKey, after, meta);
    return after;
  });
  return tx.immediate();
}

/** 写流水（全仓库只有本文件允许写 mx_wallet_ledger；request_key 重复整笔被拒） */
function writeLedger(db, memberId, pool, direction, amountFen, source, bizRef, requestKey, balanceAfter, meta) {
  try {
    db.prepare(`INSERT INTO mx_wallet_ledger
      (member_id, pool, direction, amount_cents, source, biz_ref, request_key, balance_after_cents, meta_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        memberId, pool, direction, amountFen, source,
        bizRef == null ? '' : String(bizRef),
        requestKey == null ? null : String(requestKey),
        balanceAfter,
        meta === undefined || meta === null ? null : JSON.stringify(meta),
      );
  } catch (e) {
    if (/UNIQUE constraint failed: mx_wallet_ledger.request_key/i.test(String(e.message))) {
      const err = new Error('ERR_REQUEST_KEY_DUPLICATED');
      err.code = 'ERR_REQUEST_KEY_DUPLICATED';
      err.businessCode = 409;
      throw err;
    }
    throw e;
  }
}

/** 读取（分） */
function getBalances(db, memberId) {
  const m = db.prepare('SELECT balance_mx, prize_cash FROM member WHERE id = ?').get(memberId);
  if (!m) return null;
  return { balance: m.balance_mx, prize_cash: m.prize_cash };
}

module.exports = { credit, debit, getBalances, POOLS };
