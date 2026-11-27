#!/usr/bin/env node
/**
 * R16 新 run 合成账号与四角色准备
 * - 动态读取 CURRENT_RUN.json
 * - 创建/复用 4 个会员合成账号（本轮唯一主体）
 * - 创建/复用 4 个管理员账号对应 superadmin/admin/editor/viewer
 * - 验证 DB identity、run/PID/profile/端口
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const RUN = { database: require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH), run_id: process.env.RUN_ID || 'adhoc' }; // G-90：CURRENT_RUN.json 已不在仓库，改为显式环境变量
const DB_PATH = RUN.database;
const RUN_ID = RUN.run_id;
const PROFILE = RUN.profile;
const PORTS = RUN.ports;

const Database = require('better-sqlite3');
const db = new Database(DB_PATH);

const suffix = RUN_ID.slice(-6);
const members = [
  { key: 'r16_alpha', mobile: `1390000${suffix.slice(0, 4)}`, password: 'R16alpha!' },
  { key: 'r16_beta', mobile: `1390001${suffix.slice(0, 4)}`, password: 'R16beta!' },
  { key: 'r16_gamma', mobile: `1390002${suffix.slice(0, 4)}`, password: 'R16gamma!' },
  { key: 'r16_delta', mobile: `1390003${suffix.slice(0, 4)}`, password: 'R16delta!' },
];

const admins = [
  { key: 'superadmin', username: `r16_super_${suffix}`, password: 'R16super!', group_id: 1 },
  { key: 'admin', username: `r16_admin_${suffix}`, password: 'R16admin!', group_id: 2 },
  { key: 'editor', username: `r16_editor_${suffix}`, password: 'R16editor!', group_id: 3 },
  { key: 'viewer', username: `r16_viewer_${suffix}`, password: 'R16viewer!', group_id: 4 },
];

function getOrCreateMember(m) {
  const existing = db.prepare('SELECT id FROM member WHERE mobile = ?').get(m.mobile);
  if (existing) {
    // 重置密码与余额
    db.prepare('UPDATE member SET password = ?, balance = 10000000, status = 1 WHERE id = ?').run(bcrypt.hashSync(m.password, 10), existing.id);
    return existing.id;
  }
  const info = db.prepare('INSERT INTO member (mobile, password, invite_code, balance, status) VALUES (?, ?, ?, 10000000, 1)').run(
    m.mobile, bcrypt.hashSync(m.password, 10), 'R16' + crypto.randomBytes(4).toString('hex').toUpperCase()
  );
  return info.lastInsertRowid;
}

function getOrCreateAdmin(a) {
  const existing = db.prepare('SELECT id FROM admin WHERE username = ?').get(a.username);
  if (existing) {
    db.prepare('UPDATE admin SET password = ?, group_id = ?, status = 1 WHERE id = ?').run(bcrypt.hashSync(a.password, 10), a.group_id, existing.id);
    return existing.id;
  }
  const info = db.prepare('INSERT INTO admin (username, password, group_id, status) VALUES (?, ?, ?, 1)').run(
    a.username, bcrypt.hashSync(a.password, 10), a.group_id
  );
  return info.lastInsertRowid;
}

const memberIds = {};
for (const m of members) memberIds[m.key] = getOrCreateMember(m);
const adminIds = {};
for (const a of admins) adminIds[a.key] = getOrCreateAdmin(a);

const identity = {
  run_id: RUN_ID,
  profile: PROFILE,
  ports: PORTS,
  db_path: DB_PATH,
  db_sha256: crypto.createHash('sha256').update(fs.readFileSync(DB_PATH)).digest('hex'),
  members: memberIds,
  admins: adminIds,
  created_at: new Date().toISOString(),
};

const outPath = path.resolve(__dirname, '../../../docs/evidence', RUN_ID, 'r16-run-identity.json');
fs.writeFileSync(outPath, JSON.stringify(identity, null, 2));
console.log(JSON.stringify(identity, null, 2));
db.close();
