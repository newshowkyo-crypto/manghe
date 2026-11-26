/**
 * MX 二开迁移 032：member 自助排除字段（LOOP-K N24 / G-55 / 红线 8）
 *
 * 独立字段，不复用 member.status（后台封禁）——否则到期自动恢复会连封禁一起解掉。
 * self_excluded_at：提交时刻；self_excluded_until：截止时间，NULL 表示永久排除。
 * 三种状态：两列均 NULL=未排除；until 非空=排除中且有截止时间；until 为空=永久排除。
 * 可重复执行（G-06）。直接运行块：必须显式指定 MX_DB_PATH，不设默认值（G-90）。
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const cols = db.prepare('PRAGMA table_info(member)').all().map((c) => c.name);
  const applied = [];
  if (!cols.includes('self_excluded_at')) {
    db.exec('ALTER TABLE member ADD COLUMN self_excluded_at TEXT');
    applied.push('member.self_excluded_at');
  }
  if (!cols.includes('self_excluded_until')) {
    db.exec('ALTER TABLE member ADD COLUMN self_excluded_until TEXT');
    applied.push('member.self_excluded_until');
  }
  return { ok: true, columns: applied };
};

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-06/G-90：迁移不得设默认库路径）');
    process.exitCode = 2;
  } else {
    const { getDB } = require('../lib/db');
    const r = module.exports(getDB());
    console.log('[032_self_exclusion] applied:', JSON.stringify(r));
  }
}
