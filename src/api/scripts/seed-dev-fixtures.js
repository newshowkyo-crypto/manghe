// N54（v1.4/v1.8）：开发夹具链——仅非生产环境可执行；e2e / 接线检查依赖的测试数据。
// 内容：
//   1. 测试账号 18800009999（口令 test123456，bcrypt，has_password=1）——接线检查登录用
//   2. 码池假码 seed-digital-codes.js（vendor='seed_pool'，生产无此链）
//   3. 全部盒子置为在售 status=1（生产种子链产出的库是全下架状态；开发链置回在售供 e2e/接线/浏览器复核）
// 生产环境（NODE_ENV=production）被调用即报错退出，不写入任何行。
const bcrypt = require('bcryptjs');
const { getDB, init } = require('../lib/db');

function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('[seed-dev-fixtures] FATAL: 生产环境禁止执行开发夹具链（测试账号/假码/强制在售都属开发态数据）');
    process.exit(1);
  }
  const db = init();

  // 1) 测试账号（接线检查 18800009999 / test123456）
  const mobile = '18800009999';
  const hash = bcrypt.hashSync('test123456', 10);
  const ins = db.prepare(`INSERT INTO member (mobile, password, has_password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code)
    VALUES (?, ?, 1, 0, 0, 0, 0, 0, 0, 1, 'MXN')
    ON CONFLICT(mobile) DO UPDATE SET password = excluded.password, has_password = 1`);
  const exists = db.prepare('SELECT id FROM member WHERE mobile = ?').get(mobile);
  if (exists) {
    db.prepare('UPDATE member SET password = ?, has_password = 1, status = 1 WHERE id = ?').run(hash, exists.id);
    console.log('[seed-dev-fixtures] 测试账号已更新:', mobile, '(has_password=1)');
  } else {
    ins.run(mobile, hash);
    console.log('[seed-dev-fixtures] 测试账号已创建:', mobile, '(has_password=1)');
  }

  // 2) 码池假码（幂等：seed-digital-codes 自带 INSERT 前探测）
  require('./seed-digital-codes').main();

  // 3) 盒子全部置为在售
  const r = db.prepare('UPDATE blind_box SET status = 1 WHERE id >= 8001').run();
  const n = db.prepare('SELECT count(*) c FROM blind_box WHERE id >= 8001 AND status = 1').get().c;
  console.log(`[seed-dev-fixtures] 盒子置为在售: changed=${r.changes}，在售=${n}`);

  // 自检
  const acc = db.prepare('SELECT id, has_password FROM member WHERE mobile = ?').get(mobile);
  if (!acc || acc.has_password !== 1) { console.error('[seed-dev-fixtures] 自检 FAIL（测试账号）'); process.exit(1); }
  if (n < 12) { console.error('[seed-dev-fixtures] 自检 FAIL（在售盒子不足 12）'); process.exit(1); }
  console.log('[seed-dev-fixtures] OK');
}

if (require.main === module) {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径
  main();
}
module.exports = { main };
