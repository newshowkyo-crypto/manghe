/**
 * 补建占位行：概率快照引用的 blind_box / odds_group 可能不在分页数据中，
 * 先按快照里的真实信息补齐，保证外键成立、奖品能挂上。
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const ROOT = 'E:/逆向/1';
const SRC = 'E:/逆向/github/v6max-probe/admin_pages/admin_compliance_probability_version.html';
const db = new Database(path.join(ROOT, 'database/v6max.db'));
db.pragma('journal_mode = WAL');

const j = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const rows = j.data || [];

const R = { boxNew: 0, groupNew: 0, pvSkip: 0 };

const insBox = db.prepare(`
  INSERT INTO blind_box (id, name, title, cover_image, image, price, status, sort, odds_group_id, create_time)
  VALUES (@id, @name, @title, '', '', 0, 1, 0, @odds_group_id, datetime('now'))
  ON CONFLICT(id) DO NOTHING
`);
const insGroup = db.prepare(`
  INSERT INTO odds_group (id, name, desc_text, status, odds_group_name, remark)
  VALUES (@id, @name, '', 1, @name, '由概率快照补建')
  ON CONFLICT(id) DO NOTHING
`);

const haveBox = new Set(db.prepare('SELECT id FROM blind_box').all().map(r => r.id));
const haveGrp = new Set(db.prepare('SELECT id FROM odds_group').all().map(r => r.id));

const tx = db.transaction(() => {
  for (const r of rows) {
    let sd = r.snapshot_data;
    try { sd = typeof sd === 'string' ? JSON.parse(sd) : sd; } catch { continue; }
    const bb = sd?.blind_box || {};
    const boxId = r.blind_box_id || bb.id || 0;
    const grpId = r.odds_group_id || sd?.odds_group_id || 0;
    const title = bb.title || r.blind_box_title || `box-${boxId}`;

    if (grpId && !haveGrp.has(grpId)) {
      insGroup.run({ id: grpId, name: title });
      haveGrp.add(grpId);
      R.groupNew++;
    }
    if (boxId && !haveBox.has(boxId)) {
      insBox.run({ id: boxId, name: title, title, odds_group_id: grpId });
      haveBox.add(boxId);
      R.boxNew++;
    }
  }
});
tx();

console.log(`补建: blind_box ${R.boxNew} 个, odds_group ${R.groupNew} 个`);
console.log('现有 box:', db.prepare('SELECT COUNT(*) c FROM blind_box').get().c,
            ' odds_group:', db.prepare('SELECT COUNT(*) c FROM odds_group').get().c);
db.close();
