/**
 * 钱包流水只读工具（LOOP-K N46 / G-77）
 *
 * 对账恒等式：对任意会员，两池余额各等于该池全部流水的有符号之和
 * （G-25/G-60：没有期初余额，全新库上恒成立）。
 * 本文件只读 mx_wallet_ledger 与 member 两表——全仓库只有 lib/wallet.js 能写流水表。
 * N50 的 /admin/reconciliation 复用 checkIdentity。
 */

/** 全库恒等式对账（只读）。返回 { checked_members, mismatch_count, mismatches:[…至多 limit 条] } */
function checkIdentity(db, { limit = 100 } = {}) {
  const members = db.prepare('SELECT id, balance_mx, prize_cash FROM member ORDER BY id').all();
  const sums = db.prepare(`
    SELECT member_id, pool,
      SUM(CASE WHEN direction = 'credit' THEN amount_cents ELSE -amount_cents END) AS net_cents
    FROM mx_wallet_ledger GROUP BY member_id, pool`);
  const net = new Map();
  for (const row of sums.iterate()) net.set(row.member_id + '|' + row.pool, row.net_cents || 0);
  const mismatches = [];
  for (const m of members) {
    for (const pool of ['balance', 'prize_cash']) {
      const actual = pool === 'balance' ? m.balance_mx : m.prize_cash;
      const expected = net.get(m.id + '|' + pool) || 0;
      if (Number(actual) !== Number(expected)) {
        mismatches.push({ member_id: m.id, pool, balance_cents: Number(actual), ledger_sum_cents: Number(expected), diff_cents: Number(actual) - Number(expected) });
        if (mismatches.length >= limit) return { checked_members: members.length, mismatch_count: mismatches.length, mismatches };
      }
    }
  }
  return { checked_members: members.length, mismatch_count: mismatches.length, mismatches };
}

/** 墨西哥城日界（UTC-6，无夏令时，G-08）：把 from/to 的 YYYY-MM-DD 折算成 created_at（UTC 字符串）的上下界 */
function mxDayRange(from, to) {
  const clauses = [];
  const args = [];
  if (from) { clauses.push('created_at >= ?'); args.push(String(from) + ' 06:00:00'); }
  if (to) {
    // to 当天的 CDMX 零点 +1 天 = UTC 次日 06:00
    const endDay = new Date(new Date(String(to) + 'T06:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
    clauses.push('created_at < ?');
    args.push(endDay + ' 06:00:00');
  }
  return { clauses, args };
}

module.exports = { checkIdentity, mxDayRange };
