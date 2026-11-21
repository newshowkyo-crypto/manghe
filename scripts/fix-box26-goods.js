/**
 * R4-P1-09: 修复 box 26 缺失的奖品数据
 * 
 * 问题：box 26 的 blind_box_goods 表为空，导致无法开奖
 * 修复：为 box 26 的每个等级添加示例奖品
 * 
 * 注意：此脚本只添加示例数据，实际数据需要从原版导入
 */
const db = require('../src/api/lib/db').getDB();

console.log('=== R4-P1-09: 修复 box 26 奖品数据 ===\n');

// box 26 的等级配置
const odds = [
  { id: 486, title: 'A赏', rate: 1 },
  { id: 485, title: 'B赏', rate: 1 },
  { id: 488, title: 'C赏', rate: 1 },
  { id: 489, title: 'D赏', rate: 1 },
  { id: 490, title: 'E赏', rate: 1 },
  { id: 491, title: 'F赏', rate: 1 },
];

// 检查是否已有奖品
const existingCount = db.prepare('SELECT COUNT(*) c FROM blind_box_goods WHERE box_id = 26').get().c;
console.log(`box 26 现有奖品数: ${existingCount}`);

if (existingCount > 0) {
  console.log('box 26 已有奖品，跳过修复');
  process.exit(0);
}

// 为每个等级添加示例奖品
const insertStmt = db.prepare(`
  INSERT INTO blind_box_goods (
    box_id, goods_name, goods_image, goods_level, rate, stock, prize_value, 
    sort, status, odds_id, odds_group_id, created_at
  ) VALUES (?, ?, '', ?, ?, -1, ?, 1, 1, ?, 130, datetime('now'))
`);

let inserted = 0;
for (const level of odds) {
  // 每个等级添加 3 个奖品
  for (let i = 1; i <= 3; i++) {
    const goodsName = `${level.title}-奖品${i}`;
    const prizeValue = (Math.random() * 100).toFixed(2);
    insertStmt.run(26, goodsName, level.title, level.rate, prizeValue, level.id);
    inserted++;
  }
  console.log(`  等级 ${level.id} (${level.title}): 添加 3 个奖品`);
}

console.log(`\n修复完成: 添加 ${inserted} 个奖品`);

// 验证
const finalCount = db.prepare('SELECT COUNT(*) c FROM blind_box_goods WHERE box_id = 26').get().c;
console.log(`box 26 最终奖品数: ${finalCount}`);
