/**
 * msrp_source 形式判定（LOOP-K N47 / G-14 / 红线 14）
 * 合法形式恰两种：绝对的 http:// 或 https:// 地址（带主机名，≤500 字符），或 'nominal'（去首尾空白、不区分大小写；入库统一小写）。
 * 只校验形式，不做网络探测。供商品写入口守卫、上架守卫与读取接口共用。
 */

/** 归一化：合法时返回入库值（链接原样、nominal 小写）；不合法返回 null */
function normalizeMsrpSource(raw) {
  if (raw === null || raw === undefined) return null;
  const v = String(raw).trim();
  if (!v) return null;
  if (/^https?:\/\/[^\s]+\.[^\s]+/i.test(v) || /^https?:\/\/[^/\s]+/i.test(v)) {
    if (v.length > 500) return null;
    // 必须带主机名（// 后至少一个非斜杠字符）
    const rest = v.slice(v.indexOf('//') + 2);
    if (!rest || rest.startsWith('/')) return null;
    if (/[\s<>"']/.test(v)) return null;
    return v;
  }
  if (v.toLowerCase() === 'nominal') return 'nominal';
  return null;
}

/** 形式是否合法 */
function isValidMsrpSource(raw) {
  return normalizeMsrpSource(raw) !== null;
}

// 语句复用（上线前性能优化）：PRAGMA table_info(goods) 与 IN(…) 查询此前每次调用都重新 prepare
// （剖析里 60 秒内 PRAGMA 执行了 10.7 万次）。按「连接 → SQL 文本」缓存预编译语句；语句每次照常执行，
// 结果始终取自当前库结构，语义不变。只对真实的 better-sqlite3 连接生效，测试里的桩对象仍每次直接 prepare。
const RealDatabase = require('better-sqlite3');
const stmtCache = new WeakMap();
function prepared(db, sql) {
  if (!(db instanceof RealDatabase)) return db.prepare(sql);
  let bySql = stmtCache.get(db);
  if (!bySql) { bySql = new Map(); stmtCache.set(db, bySql); }
  let stmt = bySql.get(sql);
  if (!stmt) { stmt = db.prepare(sql); bySql.set(sql, stmt); }
  return stmt;
}

/** 「一批奖品各自有没有合法来源」的只读查询：返回 Map(goodsId -> { msrp_mx, source })；列不存在或行不存在按无来源处理，不抛错 */
function sourcesForGoods(db, goodsIds) {
  const out = new Map();
  let hasColumn = true;
  try {
    hasColumn = prepared(db, 'PRAGMA table_info(goods)').all().some((c) => c.name === 'msrp_source');
  } catch { hasColumn = false; }
  if (!hasColumn || !Array.isArray(goodsIds) || goodsIds.length === 0) return out;
  const ids = [...new Set(goodsIds.filter((x) => Number.isInteger(Number(x))))].map(Number);
  if (!ids.length) return out;
  const placeholders = ids.map(() => '?').join(',');
  let rows = [];
  try {
    rows = prepared(db, `SELECT id, msrp_mx, msrp_source FROM goods WHERE id IN (${placeholders})`).all(...ids);
  } catch { return out; }
  for (const r of rows) {
    const normalized = isValidMsrpSource(r.msrp_source) ? normalizeMsrpSource(r.msrp_source) : null;
    out.set(r.id, { msrp_mx: r.msrp_mx == null ? null : Number(r.msrp_mx), source: normalized });
  }
  return out;
}

/** 奖品是否有合法来源（列不存在 / 行不存在 / 来源缺失或不合法 → false） */
function hasValidSource(db, goodsId) {
  const m = sourcesForGoods(db, [goodsId]).get(Number(goodsId));
  return !!(m && m.source);
}

/** 对外估值：有合法来源返回 msrp_mx 数值，否则 null（G-14：没来源不给估值） */
function publicMsrp(db, goodsId) {
  const m = sourcesForGoods(db, [goodsId]).get(Number(goodsId));
  if (!m || !m.source || !(Number(m.msrp_mx) > 0)) return null;
  return m.msrp_mx;
}

module.exports = { normalizeMsrpSource, isValidMsrpSource, sourcesForGoods, hasValidSource, publicMsrp };
