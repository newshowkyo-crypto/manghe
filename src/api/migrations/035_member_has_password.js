/**
 * MX 二开迁移 035：member.has_password（LOOP-K N18 / G-59）
 *
 * 「是否已设置过密码」用这一列判断（0/1，默认 0），不拿占位口令去比对。
 * 回填：迁移时口令列已是 bcrypt 格式（$2 开头）的存量账户置 1——
 * 新注册未设密码的账户存「不以 $2 开头」的占位哈希（登录永远比对失败），不得误标。
 * 可重复执行：重跑不改变任何账户的值。
 *
 * 直接运行块（G-06）：必须显式指定 MX_DB_PATH，不设默认值。
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const cols = db.prepare('PRAGMA table_info(member)').all().map((c) => c.name);
  if (!cols.includes('has_password')) {
    db.exec('ALTER TABLE member ADD COLUMN has_password INTEGER NOT NULL DEFAULT 0');
  }
  // 回填只认 bcrypt 格式（$2 开头）；占位口令不以 $2 开头，重跑结果不变
  const n = db.prepare("UPDATE member SET has_password = 1 WHERE has_password = 0 AND password LIKE '$2%'").run().changes;
  return { ok: true, column: 'member.has_password', bcrypt_backfilled: n };
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-06：迁移不得设默认库路径）');
    process.exitCode = 2;
  } else {
    const { getDB } = require('../lib/db');
    const r = module.exports(getDB());
    console.log('[035_member_has_password] applied:', JSON.stringify(r));
  }
}
