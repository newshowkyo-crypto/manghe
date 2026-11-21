/**
 * 汇总所有概率来源 → odds_item.rate
 *
 * 来源：
 *  1) 数据库 probability_version.snapshot_data（33 条后台快照）
 *  2) 探查产物 net.json 中所有含 odds[] 的响应体
 *
 * 同一 odds_id 在多个来源出现时，取 rate 最大/最新的一条。
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const db = new Database('E:/逆向/1/database/v6max.db');
const OUT = 'E:/逆向/1/src/probe/out/h5';

const src = new Map(); // odds_id -> {rate, demo, star, group, sort, title, from}

/** 从任意对象里找 odds 数组 */
function findOdds(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const x of node) { const r = findOdds(x, depth + 1); if (r) return r; }
    return null;
  }
  for (const k of ['odds', 'odds_list', 'oddsList']) {
    if (Array.isArray(node[k])) return node[k];
  }
  for (const v of Object.values(node)) {
    const r = findOdds(v, depth + 1);
    if (r) return r;
  }
  return null;
}

function absorb(arr, tag) {
  for (const o of arr) {
    if (!o || o.id == null) continue;
    const id = Number(o.id);
    const rate = Number(o.rate ?? 0);
    const demo = Number(o.demo_rate ?? 0);
    const star = Number(o.star_rate ?? 0);
    if (!rate && !demo && !star) continue;
    const cur = src.get(id);
    const cand = {
      id,
      rate: rate || cur?.rate || 0,
      demo: demo || cur?.demo || 0,
      star: star || cur?.star || 0,
      group: o.group_id ?? o.odds_group_id ?? cur?.group ?? 0,
      sort: o.sort ?? cur?.sort ?? 0,
      title: o.title ?? o.name ?? o.odds_title ?? cur?.title ?? '',
      from: tag,
    };
    // 保留信息量更大的一条（rate 非 0 优先，其次 demo/star）
    if (!cur || (cand.rate > 0 && cur.rate === 0) || (cand.demo > 0 && cur.demo === 0)) {
      src.set(id, { ...cur, ...cand });
    } else {
      src.set(id, { ...cand, ...cur, from: cur.from });
    }
  }
}

// ---- 来源 1：数据库快照 ----
let dbCount = 0;
for (const pv of db.prepare('SELECT id, odds_group_id, snapshot_data FROM probability_version').all()) {
  let s; try { s = JSON.parse(pv.snapshot_data); } catch { continue; }
  const arr = findOdds(s);
  if (arr) {
    absorb(arr.map(o => ({ ...o, group_id: o.group_id ?? pv.odds_group_id })), `db#${pv.id}`);
    dbCount += arr.length;
  }
}
console.log(`来源1 数据库快照: ${dbCount} 条等级`);

// ---- 来源 2：探查 net.json ----
let fileCount = 0, hitFiles = 0;
for (const d of fs.readdirSync(OUT)) {
  const f = path.join(OUT, d, 'net.json');
  if (!fs.existsSync(f)) continue;
  let arr;
  try { arr = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  for (const r of (Array.isArray(arr) ? arr : [])) {
    const arr2 = findOdds(r.body);
    if (arr2) { absorb(arr2, `net:${d}`); fileCount += arr2.length; hitFiles++; }
  }
}
console.log(`来源2 探查产物: ${fileCount} 条等级（${hitFiles} 次命中）`);

console.log(`\n合并后唯一 odds_id: ${src.size}`);
const withRate = [...src.values()].filter(o => o.rate > 0);
console.log(`其中 rate>0: ${withRate.length}`);

// ---- 写库 ----
const upd = db.prepare(`
  UPDATE odds_item SET rate=@rate, demo_rate=@demo, star_rate=@star, active_rate=@rate,
                       rate_field='rate', group_id=@group, sort=@sort, title=COALESCE(NULLIF(@title,''), title)
  WHERE id=@id
`);
const ins = db.prepare(`
  INSERT INTO odds_item (id, odds_id, group_id, title, rate, demo_rate, star_rate, active_rate,
                         rate_field, sort, status, update_time)
  VALUES (@id,@id,@group,@title,@rate,@demo,@star,@rate,'rate',@sort,1,0)
  ON CONFLICT(id) DO UPDATE SET rate=excluded.rate, demo_rate=excluded.demo_rate,
    star_rate=excluded.star_rate, active_rate=excluded.active_rate,
    group_id=excluded.group_id, sort=excluded.sort
`);

const tx = db.transaction(() => {
  for (const o of src.values()) {
    const p = {
      id: o.id, rate: o.rate, demo: o.demo, star: o.star,
      group: o.group || 0, sort: o.sort || 0, title: o.title || '',
    };
    const ex = db.prepare('SELECT id FROM odds_item WHERE id=?').get(o.id);
    if (ex) upd.run(p); else ins.run(p);
  }
});
tx();

console.log(`\nodds_item 总数: ${db.prepare('SELECT COUNT(*) c FROM odds_item').get().c}`);
console.log(`rate>0 的等级: ${db.prepare('SELECT COUNT(*) c FROM odds_item WHERE rate>0').get().c}`);

// ---- 覆盖度检查 ----
const cov = db.prepare(`
  SELECT b.id, b.name, COUNT(g.id) goods, COUNT(DISTINCT g.odds_id) lv,
         SUM(CASE WHEN o.rate>0 THEN 1 ELSE 0 END) withRate
  FROM blind_box_goods g
  JOIN blind_box b ON b.id=g.box_id
  LEFT JOIN odds_item o ON o.id=g.odds_id
  GROUP BY b.id ORDER BY b.id
`).all();
const full = cov.filter(c => c.withRate === c.goods).length;
const partial = cov.filter(c => c.withRate > 0 && c.withRate < c.goods).length;
const none = cov.filter(c => c.withRate === 0);
console.log(`\n盲盒覆盖: 全概率 ${full} | 部分 ${partial} | 无概率 ${none.length}`);
if (none.length) console.log('  无概率盲盒:', none.map(c => c.id).join(','));

db.close();
