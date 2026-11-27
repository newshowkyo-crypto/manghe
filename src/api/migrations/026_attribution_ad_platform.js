/**
 * MX 二开迁移 026：attribution 投放平台参数（归因编排——对接投放系统链接形态
 *   ?pixel_ID=&adType=&random=&callback=，见 RUNBOOK §附录）
 * pixel_id   投放系统塞给落地页的像素/转化 ID（点击级，多 BM 并投时每链接不同）
 * ad_type    投放平台类型（facebook/tiktok/google/…）——决定回传走哪个平台
 * random_click 投放系统的点击归因参数（防重复随机串，回传宏 {random}）
 * callback_url 联盟回传 URL（点参直带；转化时调用，宏 {random}/{goal}/{payout}/{click_id}）
 * 运行：node migrations/026_attribution_ad_platform.js
 */
function runMigration(db) {
  const added = [];
  const cols = db.prepare('PRAGMA table_info(attribution)').all().map((c) => c.name);
  if (!cols.includes('pixel_id')) { db.exec('ALTER TABLE attribution ADD COLUMN pixel_id TEXT'); added.push('pixel_id'); }
  if (!cols.includes('ad_type')) { db.exec('ALTER TABLE attribution ADD COLUMN ad_type TEXT'); added.push('ad_type'); }
  if (!cols.includes('random_click')) { db.exec('ALTER TABLE attribution ADD COLUMN random_click TEXT'); added.push('random_click'); }
  if (!cols.includes('callback_url')) { db.exec('ALTER TABLE attribution ADD COLUMN callback_url TEXT'); added.push('callback_url'); }
  return { ok: true, added };
}

module.exports = runMigration;

if (require.main === module) {
  const path = require('path');
  const Database = require('better-sqlite3');
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：拒绝运行（G-90——迁移不设默认库路径，防止误碰受保护的库）');
    process.exit(1);
  }
  const dbPath = process.env.MX_DB_PATH;
  const db = new Database(dbPath);
  db.pragma('legacy_alter_table = ON');
  const r = runMigration(db);
  console.log('[init-mx-db] 026 迁移:', JSON.stringify(r));
}
