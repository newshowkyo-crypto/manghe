#!/usr/bin/env node
/**
 * 为 box 115（yfs）创建完整概率版本，用于 R16-01/02 验证。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const RUN = { database: require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH), run_id: process.env.RUN_ID || 'adhoc' }; // G-90：CURRENT_RUN.json 已不在仓库，改为显式环境变量
const db = new Database(RUN.database);

// 创建 odds_group
const groupName = 'R16 yfs group ' + Date.now();
const groupInfo = db.prepare('INSERT INTO odds_group(name,odds_group_name,status,box_id) VALUES(?,?,1,115)').run(groupName, groupName);
const groupId = groupInfo.lastInsertRowid;

// 创建 odds_item
const oddsInfo = db.prepare('INSERT INTO odds_item(group_id,title,title_en,title_es,rate,rate_field,sort,status,box_id) VALUES(?,?,?,?,?,?,?,1,115)').run(
  groupId, 'R16 A赏', 'R16 A', 'R16 A', 100, 'rate', 1
);
const oddsId = oddsInfo.lastInsertRowid;

// 创建 blind_box_goods
const goodsInfo = db.prepare('INSERT INTO blind_box_goods(box_id,goods_name,goods_image,goods_level,prize_value,stock,rate,status,odds_id) VALUES(?,?,?,?,?,?,?,1,?)').run(
  115, 'R16 yfs prize', '', 'R16 A赏', 199, -1, 100, oddsId
);
const goodsId = goodsInfo.lastInsertRowid;

// 构建 snapshot
const snapshot = {
  blind_box: { id: 115, title: 'R14 yfs synthetic', price: '199.000', type: 2, odds_group_id: groupId },
  odds_group_id: groupId,
  rate_field: 'rate',
  total_rate: 100,
  odds: [{ id: oddsId, group_id: groupId, title: 'R16 A赏', rate: 100, active_rate: 100, active_rate_field: 'rate', sort: 1 }],
  candidate_pool: [{ odds_id: oddsId, goods_ids: [goodsId], goods: [{ id: goodsId, goods_name: 'R16 yfs prize', stock: -1, rate: 100 }] }],
  rebuilt_at: new Date().toISOString(),
  rebuilt_from: 'r16-setup',
};
const snapshotData = JSON.stringify(snapshot);
const snapshotHash = crypto.createHash('sha256').update(snapshotData).digest('hex');

db.prepare(`INSERT INTO probability_version(odds_group_id,version_code,snapshot_hash,snapshot_data,rate_sum,is_active,box_id,version,name,operator,effective_time,remark)
  VALUES(?,?,?,?,?,1,115,'1',?, 'r16-setup', datetime('now'), 'R16 yfs test version')`).run(
  groupId, `BOX115-G${groupId}-r16`, snapshotHash, snapshotData, 100, `BOX115-G${groupId}-r16`
);

// 更新 box 115 的 odds_group_id
db.prepare('UPDATE blind_box SET odds_group_id=? WHERE id=115').run(groupId);

console.log(JSON.stringify({ groupId, oddsId, goodsId, snapshotHash, version: `BOX115-G${groupId}-r16` }));
db.close();
