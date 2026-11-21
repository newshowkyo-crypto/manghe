/**
 * 概率回填：让「具体奖品行」继承「等级行」的概率
 *
 * 背景：目标站快照(odds)把奖品池拆成两类行
 *   - 等级行   id=518/519/520/522  goods_name=神话款/传说/史诗/普通  rate=1/3/6/90
 *   - 奖品行   id=891..904         goods_name=PGU 元祖/MG 卡叙...      rate=0
 * 奖品行通过 goods_level(神话款/传说/史诗/普通) 关联到等级行，
 * 因此需要把等级行的 rate 回填给同 box_id 下同等级的所有奖品行。
 *
 * 用法：node src/api/backfill-rate.js
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const DB = path.resolve('E:/逆向/1/database/v6max.db');
const db = new Database(DB);
db.pragma('foreign_keys = OFF');

const R = { boxes: 0, rows: 0, boxesSkipped: 0 };

// 1. 建立 等级名 → rate 映射（来自带概率的等级行）
const levelRows = db.prepare(`
  SELECT box_id, goods_level, MAX(rate) AS rate
  FROM blind_box_goods
  WHERE rate > 0 AND goods_level IS NOT NULL AND goods_level <> ''
  GROUP BY box_id, goods_level
`).all();

const byBox = new Map();
for (const r of levelRows) {
  if (!byBox.has(r.box_id)) byBox.set(r.box_id, new Map());
  byBox.get(r.box_id).set(String(r.goods_level).trim(), r.rate);
}
console.log(`等级映射: ${levelRows.length} 条，覆盖 ${byBox.size} 个盲盒`);

// 2. 回填 rate=0 的奖品行
const upd = db.prepare(`
  UPDATE blind_box_goods
  SET rate = ?, probability = ?, demo_rate = ?, star_rate = ?
  WHERE id = ?
`);

const tx = db.transaction(() => {
  for (const [boxId, lvMap] of byBox) {
    const rows = db.prepare(
      `SELECT id, goods_level, rate FROM blind_box_goods WHERE box_id = ? AND (rate IS NULL OR rate = 0)`
    ).all(boxId);

    let hit = 0;
    for (const r of rows) {
      const lv = String(r.goods_level || '').trim();
      const rate = lvMap.get(lv);
      if (rate == null) continue;
      upd.run(rate, rate, rate, rate, r.id);
      hit++; R.rows++;
    }
    if (hit) R.boxes++;
    else R.boxesSkipped++;
  }
});
tx();

// 3. 校验每个盲盒的 rate 之和
console.log('\n=== 各盲盒概率校验 ===');
const check = db.prepare(`
  SELECT g.box_id, b.name, SUM(g.rate) AS s, COUNT(*) AS n,
         SUM(CASE WHEN g.rate > 0 THEN 1 ELSE 0 END) AS nz
  FROM blind_box_goods g LEFT JOIN blind_box b ON b.id = g.box_id
  WHERE g.status = 1
  GROUP BY g.box_id ORDER BY s DESC
`).all();

for (const c of check) {
  const sum = Number(c.s || 0);
  const flag = sum === 100 ? '✅' : (sum === 0 ? '❌' : '⚠️');
  console.log(`  ${flag} BOX${String(c.box_id).padEnd(4)} ${String(c.name || '').slice(0, 26).padEnd(28)} rate_sum=${String(sum).padStart(5)}  奖品${String(c.n).padStart(3)}  有概率${c.nz}`);
}

// 4. 全局统计
const tot = db.prepare('SELECT COUNT(*) c FROM blind_box_goods WHERE status=1').get().c;
const nz = db.prepare('SELECT COUNT(*) c FROM blind_box_goods WHERE status=1 AND rate>0').get().c;
console.log(`\n回填: ${R.rows} 行 / ${R.boxes} 个盲盒（有命中率）`);
console.log(`全库: ${nz}/${tot} 条奖品有非零概率`);

db.close();
