/**
 * 概率体系重构 v5 —— 两级模型（基于 odds_all.json 全量采集数据）
 *
 * 目标站真实模型（实证）：
 *   odds_group  概率组（多个盲盒可共享，如 BOX40/41/42/46/47/48 共用 group=127）
 *   odds_item   组内等级条目（A赏~N赏 / 神话款~普通 / 0碰~14碰），全局唯一 id
 *   blind_box_goods  具体奖品，通过 goods_level 关联等级
 *
 * 关键：等级行 id 是全局的，不能按盲盒各存一份（否则 BOX48 会占用 A赏 id，
 *      导致 BOX40 无等级行）。因此等级必须独立成表。
 *
 * 抽奖模型：
 *   1) 按 odds_item.rate 加权抽等级（组内）
 *   2) 在该等级的奖品中等概率抽一个
 *
 * v5 改进：
 *   - 不再依赖 probability_version 快照（只覆盖 15 个盲盒）
 *   - 直接从 odds_all.json 全量采集数据重建（覆盖 44 个盲盒）
 *   - 匹配：blind_box_goods.goods_level ↔ odds_item.title（按 odds_group_id）
 *   - 无奖品的等级，其权重按有奖品等级比例再分配 → 保证盲盒内奖品和 = 100
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';

const DB = path.resolve('E:/逆向/1/database/v6max.db');
const ODDS_ALL = 'E:/逆向/1/assets/data/odds_all.json';
const IMG_MAP = 'E:/逆向/1/assets/data/image_map.json';

const db = new Database(DB);
db.pragma('foreign_keys = OFF');

const oddsAll = JSON.parse(fs.readFileSync(ODDS_ALL, 'utf8'));
const imgMap = JSON.parse(fs.readFileSync(IMG_MAP, 'utf8'));
const local = (u) => {
  if (!u) return null;
  const s = String(u);
  if (s.startsWith('/assets/')) return s;
  if (/^https?:\/\//.test(s)) return imgMap[s] || null;
  return s;
};

// ---------- 0) 确保 odds_item 表存在 ----------
db.exec(`
CREATE TABLE IF NOT EXISTS odds_item (
  id             INTEGER PRIMARY KEY,
  group_id       INTEGER NOT NULL,
  title          TEXT NOT NULL,
  title_en       TEXT,
  title_es       TEXT,
  rate           REAL NOT NULL DEFAULT 0,
  demo_rate      REAL DEFAULT 0,
  star_rate      REAL DEFAULT 0,
  active_rate    REAL DEFAULT 0,
  rate_field     TEXT,
  sort           INTEGER DEFAULT 0,
  image          TEXT,
  image_bg       TEXT,
  lottery_bg     TEXT,
  status         INTEGER DEFAULT 1,
  update_time    TEXT,
  created_at     TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_odds_item_group ON odds_item(group_id);
`);

// ---------- 1) 灌入 odds_item（从 odds_all.json）----------
const upsertItem = db.prepare(`
  INSERT INTO odds_item (id,group_id,title,title_en,title_es,rate,demo_rate,star_rate,active_rate,
                         rate_field,sort,image,image_bg,lottery_bg,status,update_time)
  VALUES (@id,@group_id,@title,@title_en,@title_es,@rate,@demo_rate,@star_rate,@active_rate,
          @rate_field,@sort,@image,@image_bg,@lottery_bg,1,@update_time)
  ON CONFLICT(id) DO UPDATE SET
    group_id=excluded.group_id, title=excluded.title, title_en=excluded.title_en,
    title_es=excluded.title_es, rate=excluded.rate, demo_rate=excluded.demo_rate,
    star_rate=excluded.star_rate, active_rate=excluded.active_rate,
    rate_field=excluded.rate_field, sort=excluded.sort, image=excluded.image,
    image_bg=excluded.image_bg, lottery_bg=excluded.lottery_bg, update_time=excluded.update_time
`);

const R = { items: 0, boxes: 0, prizes: 0, orphans: 0, groups: new Set() };
const groupLevels = new Map(); // group_id -> Map(title -> {id, rate, title})

for (const o of oddsAll.odds) {
  const rate = Number(o.rate || 0);
  upsertItem.run({
    id: Number(o.id),
    group_id: Number(o.group_id),
    title: String(o.title || '').trim(),
    title_en: o.title_en || null,
    title_es: o.title_es || null,
    rate,
    demo_rate: Number(o.demo_rate ?? rate),
    star_rate: Number(o.star_rate ?? rate),
    active_rate: Number(o.active_rate ?? rate),
    rate_field: o.active_rate_field || 'rate',
    sort: Number(o.sort || 0),
    image: local(o.image),
    image_bg: local(o.image_bg),
    lottery_bg: local(o.lottery_bg),
    update_time: o.update_time || null,
  });
  R.items++;
  R.groups.add(Number(o.group_id));
  const gid = Number(o.group_id);
  if (!groupLevels.has(gid)) groupLevels.set(gid, new Map());
  groupLevels.get(gid).set(String(o.title || '').trim(), { id: Number(o.id), rate, title: String(o.title || '').trim() });
}

// ---------- 2) 重建 blind_box_goods ----------
// 先清掉旧的等级关联（保留 rate=0 的行不动，只重置有 odds_group_id 的）
db.exec(`UPDATE blind_box_goods SET odds_group_id=NULL, probability_version_id=NULL, row_type=NULL WHERE odds_group_id IS NOT NULL`);

const updGoods = db.prepare(`
  UPDATE blind_box_goods SET rate=?,probability=?,demo_rate=?,star_rate=?,
    odds_group_id=?,probability_version_id=NULL,goods_level=?,row_type='prize' WHERE id=?
`);

// 匹配等级：精确 → 前缀
const findLevel = (lvlMap, lv) => {
  if (!lv) return null;
  const key = String(lv).trim();
  if (lvlMap.has(key)) return lvlMap.get(key);
  for (const [t, it] of lvlMap) {
    if (t && (key.startsWith(t) || t.startsWith(key))) return it;
  }
  return null;
};

for (const [bid, arr] of Object.entries(oddsAll.byBox)) {
  if (!arr || !arr.length) continue;
  const boxId = Number(bid);
  const gid = Number(arr[0].group_id);
  const lvlMap = groupLevels.get(gid);
  if (!lvlMap || !lvlMap.size) { console.log(`  ⚠️ box ${boxId} group ${gid} 无等级`); continue; }

  const rows = db.prepare(
    `SELECT id, goods_name, goods_level FROM blind_box_goods WHERE box_id=? AND status=1`
  ).all(boxId);
  if (!rows.length) { console.log(`  ⚠️ box ${boxId} 无奖品行`); continue; }

  const groups = new Map(); // title -> [{id, name}]
  const unmatched = [];
  for (const r of rows) {
    const it = findLevel(lvlMap, String(r.goods_level || '').trim());
    if (!it) { unmatched.push(r); continue; }
    if (!groups.has(it.title)) groups.set(it.title, []);
    groups.get(it.title).push(r);
  }

  // 分摊权重
  let total = 0;
  const assign = [];
  for (const [title, list] of groups) {
    const it = lvlMap.get(title);
    const n = list.length || 1;
    for (const r of list) {
      const rate = it.rate / n;
      assign.push({ id: r.id, rate, title, name: r.goods_name });
      total += rate;
    }
  }
  R.prizes += assign.length;
  if (unmatched.length) R.orphans += unmatched.length;

  // 无奖品的等级 → 其权重按有奖品等级比例再分配
  const usedTitles = new Set(groups.keys());
  const orphan = [...lvlMap.values()].filter(it => !usedTitles.has(it.title)).reduce((a, it) => a + it.rate, 0);
  if (orphan > 0 && total > 0) {
    const k = (total + orphan) / total;
    for (const a of assign) a.rate *= k;
    total *= k;
  }
  if (!assign.length) continue;

  // 归一到 100（保持相对比例）
  if (total > 0) {
    const k = 100 / total;
    for (const a of assign) a.rate *= k;
  }
  for (const a of assign) a.rate = Math.round(a.rate * 1e6) / 1e6;
  const diff = Math.round((100 - assign.reduce((s, a) => s + a.rate, 0)) * 1e6) / 1e6;
  if (diff !== 0) {
    let mx = assign[0];
    for (const a of assign) if (a.rate > mx.rate) mx = a;
    mx.rate = Math.round((mx.rate + diff) * 1e6) / 1e6;
  }

  for (const a of assign) {
    updGoods.run(a.rate, a.rate, a.rate, a.rate, gid, a.title, a.id);
  }
  R.boxes++;
}

console.log(`odds_item 等级: ${R.items} 条（${R.groups.size} 组）`);
console.log(`重建盲盒: ${R.boxes} 个 | 奖品概率: ${R.prizes} 条 | 未匹配等级奖品: ${R.orphans}`);

console.log('\n=== odds_item 分组 ===');
const gr = db.prepare(`
  SELECT i.group_id, g.name, COUNT(*) n, SUM(i.rate) s
  FROM odds_item i LEFT JOIN odds_group g ON g.id=i.group_id
  GROUP BY i.group_id ORDER BY i.group_id
`).all();
for (const x of gr) {
  console.log(`  group ${String(x.group_id).padEnd(5)} ${String(x.name || '').slice(0, 24).padEnd(26)} 等级${String(x.n).padStart(3)} rate和=${Number(x.s).toFixed(4)}`);
}

console.log('\n=== 各盲盒奖品 rate_sum ===');
const detail = db.prepare(`
  SELECT g.box_id, b.name, SUM(g.rate) s, COUNT(*) n
  FROM blind_box_goods g LEFT JOIN blind_box b ON b.id=g.box_id
  WHERE g.status=1 AND g.rate>0 GROUP BY g.box_id ORDER BY g.box_id
`).all();
let ok = 0;
for (const d of detail) {
  const s = Math.round(Number(d.s || 0) * 1e4) / 1e4;
  if (s === 100) ok++;
  console.log(`  ${s === 100 ? '✅' : '⚠️'} BOX${String(d.box_id).padEnd(4)} ${String(d.name || '').slice(0, 24).padEnd(26)} sum=${String(s).padStart(7)} 奖品${String(d.n).padStart(3)}`);
}
console.log(`\n✅ sum=100: ${ok}/${detail.length}`);

const nz = db.prepare(`SELECT COUNT(*) c FROM blind_box_goods WHERE status=1 AND rate>0`).get().c;
const tot = db.prepare(`SELECT COUNT(*) c FROM blind_box_goods WHERE status=1`).get().c;
console.log(`全库: ${nz}/${tot} 条奖品有非零概率`);

// ---------- 3) 为每个盲盒创建激活的概率版本 ----------
console.log('\n=== 创建 probability_version ===');

// 禁用所有旧版本
db.exec(`UPDATE probability_version SET is_active = 0 WHERE is_active = 1`);

const insertVersion = db.prepare(`
  INSERT INTO probability_version 
  (odds_group_id, version_code, snapshot_hash, snapshot_data, rate_sum, is_active, box_id, version, name, operator, effective_time, remark)
  VALUES (?, ?, ?, ?, ?, 1, ?, 1, ?, 'system', datetime('now'), 'rebuild-probability v5')
`);

const getBoxGoods = db.prepare(`
  SELECT id, goods_name, goods_image, goods_level, rate, prize_value, stock, odds_group_id
  FROM blind_box_goods WHERE box_id = ? AND status = 1 AND rate > 0 ORDER BY id
`);

// 获取 odds_item 映射（group_id -> [{id, title, rate}]）
const oddsItems = db.prepare(`
  SELECT id, group_id, title, rate FROM odds_item WHERE status = 1 ORDER BY group_id, sort
`).all();
const oddsByGroup = new Map();
for (const item of oddsItems) {
  if (!oddsByGroup.has(item.group_id)) oddsByGroup.set(item.group_id, []);
  oddsByGroup.get(item.group_id).push(item);
}

const boxes = db.prepare(`
  SELECT b.id, b.name, b.price, b.odds_group_id as box_odds_group
  FROM blind_box b
  WHERE EXISTS (SELECT 1 FROM blind_box_goods g WHERE g.box_id = b.id AND g.status = 1 AND g.rate > 0)
  ORDER BY b.id
`).all();

let created = 0;
for (const box of boxes) {
  const goods = getBoxGoods.all(box.id);
  if (!goods.length) continue;
  
  const oddsGroupId = goods[0].odds_group_id || box.box_odds_group;
  if (!oddsGroupId) continue;
  
  // 获取该组的 odds_item
  const groupOdds = oddsByGroup.get(oddsGroupId) || [];
  if (!groupOdds.length) continue;
  
  // 只保留有对应奖品的等级
  const goodsLevels = new Set(goods.map(g => g.goods_level));
  const validOdds = groupOdds.filter(o => goodsLevels.has(o.title));
  if (!validOdds.length) continue;
  
  // 构建快照数据
  const snapshot = {
    blind_box: { id: box.id, name: box.name, price: box.price },
    odds_group_id: oddsGroupId,
    candidate_pool: goods.map(g => ({
      odds_id: g.id,
      goods_level: g.goods_level,
      goods_name: g.goods_name,
      goods_image: g.goods_image,
      rate: g.rate,
      prize_value: g.prize_value,
      stock: g.stock,
    })),
    odds: validOdds.map(o => ({
      id: o.id,
      title: o.title,
      rate: o.rate,
    })),
    created_at: new Date().toISOString(),
  };
  
  const snapshotData = JSON.stringify(snapshot);
  const snapshotHash = crypto.createHash('sha256').update(snapshotData).digest('hex');
  const rateSum = goods.reduce((s, g) => s + (g.rate || 0), 0);
  const versionCode = `BOX${box.id}-v5-${snapshotHash.slice(0, 8)}`;
  
  insertVersion.run(
    oddsGroupId,
    versionCode,
    snapshotHash,
    snapshotData,
    rateSum,
    box.id,
    `重建 v5 - ${box.name.slice(0, 30)}`
  );
  created++;
}

console.log(`创建 probability_version: ${created} 个`);

// 更新 blind_box.odds_group_id
const updateBoxGroup = db.prepare(`UPDATE blind_box SET odds_group_id = ? WHERE id = ?`);
for (const box of boxes) {
  const goods = getBoxGoods.all(box.id);
  if (!goods.length) continue;
  const oddsGroupId = goods[0].odds_group_id || box.box_odds_group;
  if (oddsGroupId) updateBoxGroup.run(oddsGroupId, box.id);
}
console.log(`更新 blind_box.odds_group_id: ${boxes.length} 个`);

// 验证
const activeVersions = db.prepare(`SELECT COUNT(*) as cnt FROM probability_version WHERE is_active = 1`).get().cnt;
console.log(`\n激活概率版本: ${activeVersions}`);

db.close();
