/**
 * MX 二开迁移 005：blind_box_goods 加 mx_meta（任务卡 J05，越界白名单 B4 已记录）
 * mx_meta JSON 约定（J06 seed 写入、J05 fair 流程读取）：
 *   { goods_id, value_cents, odds_bps, fulfill_type, cashout_rate_bps,
 *     deliverable_countries, special, age_affinity }
 * 背景 prize_record.goods_id 即 blind_box_goods.id（V6MAX 开奖写法 order.js:389），
 * 奖品实体 = blind_box_goods 行；MX 履约/回收元数据经 mx_meta 自包含，不回连 goods 表。
 * 运行：node migrations/005_mx_blind_box_goods_meta.js
 */
module.exports = function runMigration(db) {
  db.pragma('legacy_alter_table = ON');
  const has = db.prepare('PRAGMA table_info(blind_box_goods)').all().some((c) => c.name === 'mx_meta');
  if (!has) {
    db.exec('ALTER TABLE blind_box_goods ADD COLUMN mx_meta TEXT');
    return ['blind_box_goods.mx_meta'];
  }
  return [];
};

if (require.main === module) {
  const { getDB } = require('../lib/db');
  const applied = module.exports(getDB());
  console.log('[005_mx_blind_box_goods_meta] applied:', applied.length ? applied.join(', ') : '(already up to date)');
}
