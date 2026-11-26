/**
 * MX 二开迁移 033：回购率红线收口（LOOP-K N06 / G-28）
 * 把已保存的高于 9200 bps 的回收率压回 9200，三处存量都处理：
 *   1. track_settings 的 recycle_rates（JSON，四品类值）
 *   2. blind_box_goods.mx_meta.cashout_rate_bps
 *   3. goods.cashout_rate
 * 可重复执行（幂等）；返回被压回的条数。
 * 运行：MX_DB_PATH=<库路径> node migrations/033_recycle_rate_cap.js
 */
function runMigration(db) {
  let clamped = 0;
  const CAP = 9200;

  // 1. track_settings.recycle_rates
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'recycle_rates'").get();
  if (row) {
    try {
      const rates = JSON.parse(row.value || '{}');
      let changed = false;
      for (const k of Object.keys(rates)) {
        if (Number.isInteger(rates[k]) && rates[k] > CAP) { rates[k] = CAP; changed = true; clamped++; }
      }
      if (changed) {
        db.prepare("UPDATE track_settings SET value = ?, updated_at = datetime('now') WHERE key = 'recycle_rates'").run(JSON.stringify(rates));
      }
    } catch { /* JSON 损坏：跳过（不算压回） */ }
  }

  // 2. blind_box_goods.mx_meta.cashout_rate_bps
  const bgs = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE mx_meta IS NOT NULL').all();
  const updBg = db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?');
  for (const r of bgs) {
    let mx;
    try { mx = JSON.parse(r.mx_meta); } catch { continue; }
    if (!mx || typeof mx !== 'object') continue;
    const v = Number(mx.cashout_rate_bps);
    if (Number.isInteger(v) && v > CAP) {
      mx.cashout_rate_bps = CAP;
      updBg.run(JSON.stringify(mx), r.id);
      clamped++;
    }
  }

  // 3. goods.cashout_rate
  const nGoods = db.prepare('UPDATE goods SET cashout_rate = ? WHERE cashout_rate > ?').run(CAP, CAP);
  clamped += nGoods.changes;

  return { ok: true, clamped };
}

module.exports = runMigration;

// 直接运行（G-06/G-90）：必须显式指定 MX_DB_PATH，不设默认值；检查放在打开任何数据库之前
if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('[033_recycle_rate_cap] 未指定 MX_DB_PATH：拒绝运行（本迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const { getDB } = require('../lib/db');
  const r = runMigration(getDB());
  console.log('[033_recycle_rate_cap] 压回条数:', r.clamped);
}
