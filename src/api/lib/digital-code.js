// 数字品发码状态机（任务卡 J20 / M6 / 红线 A7 防重发；L07 生产只发真实码）
// available → issued → claimed；issue 用原子条件 UPDATE（码池耗尽 503；并发安全）
// L07：生产（NODE_ENV=production 且无逃生门）只发 vendor != 'seed_pool' 的真实码——
//   seed_pool 是联调假码，绝不在生产发给用户；真实码经 scripts/import-digital-codes.js 导入
const ALLOWED = { available: ['issued'], issued: ['claimed'], claimed: [] };

function transition(db, codeId, action, extra = {}) {
  const code = db.prepare('SELECT * FROM digital_code WHERE id = ?').get(codeId);
  if (!code) { const e = new Error('El código no existe.'); e.businessCode = 404; throw e; }
  if (!ALLOWED[code.status].includes(action)) {
    const e = new Error(`ERR_BAD_CODE_TRANSITION: ${code.status} → ${action} no permitida`);
    e.code = 'ERR_BAD_CODE_TRANSITION';
    e.businessCode = 422;
    throw e;
  }
  db.prepare(`UPDATE digital_code SET status = ?, issued_to = COALESCE(?, issued_to), issued_at = datetime('now') WHERE id = ?`)
    .run(action, extra.issued_to || null, codeId);
  return db.prepare('SELECT * FROM digital_code WHERE id = ?').get(codeId);
}

/**
 * 从码池原子领码（红线 A7：唯一约束 + 状态机防重发）
 * L07：生产环境（无逃生门）只发真实码（vendor != 'seed_pool'）；非生产零回归
 * @returns 码行；池空抛 503
 */
function issue(db, goodsId, memberId, prizeId) {
  const guard = require('./mock-guard');
  const prodRealOnly = guard.isProd() && !guard.mockAllowedInProd();
  const sql = prodRealOnly
    ? `UPDATE digital_code SET status = 'issued', issued_to = ?, issued_at = datetime('now')
       WHERE id = (SELECT id FROM digital_code WHERE goods_id = ? AND status = 'available' AND vendor != 'seed_pool' LIMIT 1) AND status = 'available'`
    : `UPDATE digital_code SET status = 'issued', issued_to = ?, issued_at = datetime('now')
       WHERE id = (SELECT id FROM digital_code WHERE goods_id = ? AND status = 'available' LIMIT 1) AND status = 'available'`;
  const claimed = db.prepare(sql).run(prizeId, goodsId);
  if (!claimed.changes) {
    const msg = prodRealOnly
      ? 'ERR_CODE_POOL_EMPTY: inventario de códigos reales agotado; contacta al soporte para reabastecer (en producción solo se envían códigos de proveedores reales)'
      : 'ERR_CODE_POOL_EMPTY: la poza de códigos se agotó; contacta al soporte para reabastecer';
    const e = new Error(msg);
    e.code = 'ERR_CODE_POOL_EMPTY';
    e.businessCode = 503;
    throw e;
  }
  return db.prepare('SELECT * FROM digital_code WHERE goods_id = ? AND issued_to = ? ORDER BY id DESC LIMIT 1').get(goodsId, prizeId);
}

/** L07：真实码库存（vendor != 'seed_pool' 的 available 按商品计数；只读，commercial-readiness 消费） */
function realStock(db) {
  return db.prepare("SELECT goods_id, count(*) n FROM digital_code WHERE status = 'available' AND vendor != 'seed_pool' GROUP BY goods_id")
    .all().reduce((m, r) => { m[r.goods_id] = r.n; return m; }, {});
}

module.exports = { transition, issue, realStock, ALLOWED };
