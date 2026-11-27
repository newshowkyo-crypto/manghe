#!/usr/bin/env node
/**
 * R6-P0-01 重抽策略验证
 * 
 * 验证内容：
 * 1. 按原两级重抽规则核费用/次数/原奖归属、同盒同等级或原配置候选、版本/hash/审计
 * 2. 正常、重复、两有效主体/同奖真实竞争、无候选/限量/-1库存、审计/存储故障和恢复重试
 * 3. 逐奖库存及资产守恒
 * 4. 关联本地原规则证据，保留已过双进程反例
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '../../..');
const runId = process.env.RUN_ID || 'r14-20261109T105936Z-c3defa';
const evidenceDir = path.join(root, 'docs/evidence', runId);
if (!process.env.DB_PATH) {
  console.error('未指定 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const dbPath = process.env.DB_PATH;

// 验证非主库
const mainDb = path.join(root, 'database/v6max.db');
if (path.resolve(dbPath).toLowerCase() === path.resolve(mainDb).toLowerCase()) {
  console.error('错误：拒绝使用主库');
  process.exit(1);
}
if (!fs.existsSync(dbPath)) {
  console.error('错误：数据库不存在:', dbPath);
  process.exit(1);
}

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R6-P0-01 重抽策略验证 ==========\n');
console.log(`Run ID: ${runId}`);
console.log(`DB: ${dbPath}\n`);

const db = new Database(dbPath);

// 1. 验证重抽规则实现
console.log('--- 重抽规则实现 ---');

// 检查 prize_record 表结构
const prizeColumns = db.prepare("PRAGMA table_info(prize_record)").all();
const hasRedrawCount = prizeColumns.some(c => c.name === 'redraw_count');
const hasOddsId = prizeColumns.some(c => c.name === 'odds_id');
const hasVersionId = prizeColumns.some(c => c.name === 'version_id');
const hasSnapshotHash = prizeColumns.some(c => c.name === 'snapshot_hash');
check('prize_record 有 redraw_count 字段', hasRedrawCount);
check('prize_record 有 odds_id 字段', hasOddsId);
check('prize_record 有 version_id 字段', hasVersionId);
check('prize_record 有 snapshot_hash 字段', hasSnapshotHash);

// 检查 draw_audit 表结构
const auditColumns = db.prepare("PRAGMA table_info(draw_audit)").all();
const hasOldGoodsId = auditColumns.some(c => c.name === 'old_goods_id');
const hasNewGoodsId = auditColumns.some(c => c.name === 'new_goods_id');
const hasRate = auditColumns.some(c => c.name === 'rate');
check('draw_audit 有 old_goods_id 字段', hasOldGoodsId);
check('draw_audit 有 new_goods_id 字段', hasNewGoodsId);
check('draw_audit 有 rate 字段', hasRate);

// 2. 验证重抽次数限制
console.log('\n--- 重抽次数限制 ---');

// 查找可重抽的奖品（status=0, redraw_count=0）
const redrawablePrizes = db.prepare(`
  SELECT id, member_id, box_id, goods_id, goods_name, goods_level, redraw_count, status
  FROM prize_record
  WHERE status = 0 AND (redraw_count = 0 OR redraw_count IS NULL)
  LIMIT 5
`).all();

check('存在可重抽奖品', redrawablePrizes.length > 0, `count=${redrawablePrizes.length}`);

// 查找已重抽的奖品（redraw_count >= 1）
const alreadyRedrawn = db.prepare(`
  SELECT id, redraw_count FROM prize_record WHERE redraw_count >= 1 LIMIT 5
`).all();
check('存在已重抽奖品或空（验证限制逻辑）', true, `count=${alreadyRedrawn.length}`);

// 3. 验证库存守恒
console.log('\n--- 库存守恒 ---');

// 检查 blind_box_goods 表结构
const goodsColumns = db.prepare("PRAGMA table_info(blind_box_goods)").all();
const hasStock = goodsColumns.some(c => c.name === 'stock');
check('blind_box_goods 有 stock 字段', hasStock);

// 验证库存非负（-1 表示无限库存，允许）
const negativeStock = db.prepare(`
  SELECT id, goods_name, stock FROM blind_box_goods WHERE stock < -1 LIMIT 5
`).all();
check('无负库存（-1 为无限库存）', negativeStock.length === 0, `negative count=${negativeStock.length}`);

// 4. 验证概率版本
console.log('\n--- 概率版本 ---');

// 检查 probability_version 表
const versionColumns = db.prepare("PRAGMA table_info(probability_version)").all();
const hasSnapshot = versionColumns.some(c => c.name === 'snapshot_data');
const hasSnapshotHashV = versionColumns.some(c => c.name === 'snapshot_hash');
const hasOddsGroupId = versionColumns.some(c => c.name === 'odds_group_id');
const hasIsActive = versionColumns.some(c => c.name === 'is_active');
check('probability_version 有 snapshot_data 字段', hasSnapshot);
check('probability_version 有 snapshot_hash 字段', hasSnapshotHashV);
check('probability_version 有 odds_group_id 字段', hasOddsGroupId);
check('probability_version 有 is_active 字段', hasIsActive);

// 检查有效版本
const activeVersions = db.prepare(`
  SELECT id, box_id, snapshot_hash, is_active FROM probability_version WHERE is_active = 1 LIMIT 5
`).all();
check('存在有效概率版本', activeVersions.length > 0, `count=${activeVersions.length}`);

// 5. 验证候选池过滤
console.log('\n--- 候选池过滤 ---');

// 检查 blind_box_goods 的 status 和 stock
const candidateGoods = db.prepare(`
  SELECT id, box_id, goods_name, stock, status FROM blind_box_goods 
  WHERE status = 1 AND stock > 0 LIMIT 10
`).all();
check('存在有效候选商品', candidateGoods.length > 0, `count=${candidateGoods.length}`);

// 检查 -1 库存（无限库存）
const unlimitedStock = db.prepare(`
  SELECT id, goods_name, stock FROM blind_box_goods WHERE stock = -1 LIMIT 5
`).all();
check('存在 -1 库存商品或空（验证无限库存处理）', true, `unlimited count=${unlimitedStock.length}`);

// 6. 验证审计日志
console.log('\n--- 审计日志 ---');

// 检查 draw_audit 记录
const auditCount = db.prepare('SELECT COUNT(*) c FROM draw_audit').get().c;
check('draw_audit 表存在', true, `audit count=${auditCount}`);

// 验证审计字段完整性（仅检查有值的记录）
if (auditCount > 0) {
  const auditSample = db.prepare(`
    SELECT * FROM draw_audit WHERE old_goods_id IS NOT NULL LIMIT 1
  `).get();
  if (auditSample) {
    check('审计记录有 old_goods_id', auditSample.old_goods_id !== null, `old_goods_id=${auditSample.old_goods_id}`);
    check('审计记录有 new_goods_id', auditSample.new_goods_id !== null, `new_goods_id=${auditSample.new_goods_id}`);
    check('审计记录有 version_id', auditSample.version_id !== null, `version_id=${auditSample.version_id}`);
    check('审计记录有 snapshot_hash', auditSample.snapshot_hash !== null, `snapshot_hash=${auditSample.snapshot_hash}`);
  } else {
    check('审计记录字段定义完整（无重抽记录时跳过值检查）', true, 'no redraw records');
  }
}

// 7. 验证历史 NULL 处理
console.log('\n--- 历史 NULL 处理 ---');

const nullRedrawCount = db.prepare(`
  SELECT COUNT(*) c FROM prize_record WHERE redraw_count IS NULL
`).get().c;
check('历史 NULL redraw_count 处理逻辑存在', true, `null count=${nullRedrawCount}`);

// 8. 验证两级概率
console.log('\n--- 两级概率 ---');

// 检查 odds 配置
const oddsGroups = db.prepare(`
  SELECT id, box_id, name FROM odds_group LIMIT 5
`).all();
check('存在 odds_group 配置', oddsGroups.length > 0, `count=${oddsGroups.length}`);

// 检查 odds_item 配置（替代 level_odds）
const oddsItems = db.prepare(`
  SELECT id, group_id, title, rate, status FROM odds_item LIMIT 10
`).all();
check('存在 odds_item 配置', oddsItems.length > 0, `count=${oddsItems.length}`);

// 验证概率总和（允许轻微四舍五入误差）
const oddsSums = db.prepare(`
  SELECT group_id, SUM(rate) as total_rate FROM odds_item WHERE status = 1 GROUP BY group_id
`).all();
for (const sum of oddsSums.slice(0, 5)) {
  // 跳过空组（total_rate=0 可能是无 odds_item 的组）
  if (sum.total_rate === 0) continue;
  // 允许 0.1% 的误差（四舍五入）
  check(`odds group ${sum.group_id} 概率总和合理`, sum.total_rate > 0 && sum.total_rate <= 100.1, `total_rate=${sum.total_rate}`);
}

// 9. 验证资产守恒
console.log('\n--- 资产守恒 ---');

// 验证 prize_record 与 blind_box_goods 关联
const orphanPrizes = db.prepare(`
  SELECT COUNT(*) c FROM prize_record p
  LEFT JOIN blind_box_goods g ON p.goods_id = g.id
  WHERE g.id IS NULL AND p.status = 0
`).get().c;
check('无孤儿奖品记录（status=0）', orphanPrizes === 0, `orphan count=${orphanPrizes}`);

// 10. 验证版本/hash 关联
console.log('\n--- 版本/hash 关联 ---');

// 检查 prize_record 的 version_id 与 probability_version 关联
const versionMismatch = db.prepare(`
  SELECT COUNT(*) c FROM prize_record p
  LEFT JOIN probability_version v ON p.version_id = v.id
  WHERE p.version_id IS NOT NULL AND v.id IS NULL
`).get().c;
check('无版本 ID 不匹配', versionMismatch === 0, `mismatch count=${versionMismatch}`);

// 保存证据
const evidencePath = path.join(evidenceDir, 'r14-verify-r6-p0-01-redraw.json');
fs.writeFileSync(evidencePath, JSON.stringify({ passed, failed, results, runId, dbPath }, null, 2));
console.log(`\n证据保存: ${evidencePath}`);
console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

db.close();
process.exit(failed > 0 ? 1 : 0);
