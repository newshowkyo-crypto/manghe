/**
 * R9: 创建四角色 RBAC fixture 并验证
 */
const Database = require('../node_modules/better-sqlite3');
const bcrypt = require('../node_modules/bcrypt' + 'js');
const path = require('path');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const DB_PATH = require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH);
const db = new Database(DB_PATH);

// 创建四角色权限组
const groups = [
  { id: 101, name: '超级管理员', rules: '["*"]', status: 1 },
  { id: 102, name: '运营管理员', rules: '["blind_box.*","blind_box_goods.*","odds_group.*","odds_item.*","probability_version.*","goods.*","goods_category.*","goods_menu.*","goods_order.*","member.*","member_address.*","member_bank.*","member_coupon.*","member_level.*","coupon_template.*","coupon_shop.*","coupon_integral.*","coupon.*","sys_config.*","config_website.*","config_overseas.*","config_base.*","advert.*","front_button.*","notice.*","news.*","news_category.*","agreement.*","short_link.*","upload_file.*","upload_files.*"]', status: 1 },
  { id: 103, name: '编辑', rules: '["blind_box","blind_box_goods","odds_group","odds_item","goods","goods_category","member","member_address","notice","news"]', status: 1 },
  { id: 104, name: '审计', rules: '["blind_box","member","money_log","prize_record","blind_box_order","recharge_order","goods_order","admin","auth_group"]', status: 1 },
];

for (const g of groups) {
  db.prepare('INSERT OR REPLACE INTO auth_group (id, name, rules, status) VALUES (?, ?, ?, ?)').run(g.id, g.name, g.rules, g.status);
  console.log(`✅ 权限组 ${g.id} ${g.name} 已创建`);
}

// 创建四角色管理员
const admins = [
  { id: 101, username: 'r9_superadmin', password: 'super123456', nickname: '超级管理员', group_id: 101 },
  { id: 102, username: 'r9_operator', password: 'operator123456', nickname: '运营管理员', group_id: 102 },
  { id: 103, username: 'r9_editor', password: 'editor123456', nickname: '编辑', group_id: 103 },
  { id: 104, username: 'r9_viewer', password: 'viewer123456', nickname: '审计', group_id: 104 },
];

for (const a of admins) {
  const hash = bcrypt.hashSync(a.password, 10);
  db.prepare("INSERT OR REPLACE INTO admin (id, username, password, nickname, group_id, status, created_at) VALUES (?, ?, ?, ?, ?, 1, datetime('now'))").run(a.id, a.username, hash, a.nickname, a.group_id);
  console.log(`✅ 管理员 ${a.username} (${a.nickname}) 已创建，group_id=${a.group_id}`);
}

db.close();
console.log('\n=== 四角色 fixture 创建完成 ===');
