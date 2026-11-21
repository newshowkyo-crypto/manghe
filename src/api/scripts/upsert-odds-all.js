const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 将 odds_all.json（源站 API 采集的全量概率）upsert 进 odds_item 表。
 *
 * 与 rebuild-probability.js 的区别：
 *   - rebuild 从 probability_version 快照灌入（只有 15 条版本覆盖的盲盒）
 *   - 本脚本从 odds_all.json 灌入（44 个盲盒 / 73 等级 / 12 组，更全）
 *
 * 同时：
 *   - 补齐缺失的 odds_group
 *   - 把 blind_box.odds_group_id 关联到采集到的 group
 *   - 把 blind_box.probability_version_id 置空（避免 rebuild 误用旧快照）
 */
const fs=require('fs');
const path=require('path');
const Database=require('better-sqlite3');
// R3-P1-07: 支持 DB_PATH 环境变量
const { getTestDbPath } = require('../lib/test-db');

const DB=r13TestContext.dbPath;
const DATA = 'E:/逆向/1/assets/data/odds_all.json';
const IMG_MAP = 'E:/逆向/1/assets/data/image_map.json';

const db = new Database(DB);
db.pragma('foreign_keys = OFF');

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const imgMap = JSON.parse(fs.readFileSync(IMG_MAP, 'utf8'));
const local = (u) => {
  if (!u) return null;
  const s = String(u);
  if (s.startsWith('/assets/')) return s;
  if (/^https?:\/\//.test(s)) return imgMap[s] || null;
  return s;
};

// ---------- 1) 补齐 odds_group ----------
const existingGroups = new Set(
  db.prepare('SELECT id FROM odds_group').all().map(r => r.id)
);
const insertGroup = db.prepare(`
  INSERT OR IGNORE INTO odds_group (id, name, status, created_at)
  VALUES (?, ?, 1, datetime('now'))
`);
for (const gid of Object.keys(data.groups).map(Number).sort((a, b) => a - b)) {
  if (!existingGroups.has(gid)) {
    insertGroup.run(gid, `采集组 ${gid}`);
    console.log(`  + odds_group ${gid}`);
  }
}

// ---------- 2) upsert odds_item ----------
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

const R = { items: 0, boxes: 0, boxesLinked: 0, groups: new Set() };
const tx = db.transaction(() => {
  for (const o of data.odds) {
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
  }

  // ---------- 3) 关联 blind_box.odds_group_id ----------
  const updBox = db.prepare(
    'UPDATE blind_box SET odds_group_id=? WHERE id=?'
  );
  for (const [bid, arr] of Object.entries(data.byBox)) {
    if (!arr || !arr.length) continue;
    const gid = Number(arr[0].group_id);
    updBox.run(gid, Number(bid));
    R.boxes++;
    R.boxesLinked++;
  }
});
tx();

console.log(`\nodds_item upsert: ${R.items} 条（${R.groups.size} 组）`);
console.log(`blind_box 关联: ${R.boxesLinked} 个盲盒`);

console.log('\n=== odds_item 分组 ===');
const gr = db.prepare(`
  SELECT i.group_id, g.name, COUNT(*) n, SUM(i.rate) s
  FROM odds_item i LEFT JOIN odds_group g ON g.id=i.group_id
  GROUP BY i.group_id ORDER BY i.group_id
`).all();
for (const x of gr) {
  console.log(`  group ${String(x.group_id).padEnd(5)} ${String(x.name || '').slice(0, 24).padEnd(26)} 等级${String(x.n).padStart(3)} rate和=${Number(x.s).toFixed(4)}`);
}

db.close();
console.log('\n✅ 完成');
