/**
 * probability.js 单元测试（批次 B 更新）
 * 验证按 odds_id 精确关联，无全池 fallback
 */
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { drawLevel, drawPrizeInLevel, findOddsById, getGoodsByOddsId } = require('../lib/probability');

test('drawLevel: 返回 {odds, weight} 结构', () => {
  const odds = [
    { id: 1, title: 'A', rate: 10 },
    { id: 2, title: 'B', rate: 20 },
    { id: 3, title: 'C', rate: 70 },
  ];
  for (let i = 0; i < 100; i++) {
    const result = drawLevel(odds, 'rate');
    assert.ok(result);
    assert.ok(result.odds);
    assert.ok(typeof result.weight === 'number');
    assert.ok(result.weight > 0);
    assert.ok([1, 2, 3].includes(result.odds.id));
  }
});

test('drawLevel: 按权重分布', () => {
  const odds = [
    { id: 1, title: 'A', rate: 0 },
    { id: 2, title: 'B', rate: 100 },
  ];
  const counts = { 1: 0, 2: 0 };
  for (let i = 0; i < 100; i++) {
    const result = drawLevel(odds, 'rate');
    counts[result.odds.id]++;
  }
  assert.strictEqual(counts[1], 0); // 0 权重不中
  assert.strictEqual(counts[2], 100);
});

test('drawLevel: 全部 0 权重返回 null', () => {
  const odds = [
    { id: 1, title: 'A', rate: 0 },
    { id: 2, title: 'B', rate: 0 },
  ];
  const result = drawLevel(odds, 'rate');
  assert.strictEqual(result, null);
});

test('drawLevel: 空数组返回 null', () => {
  assert.strictEqual(drawLevel([]), null);
});

test('drawLevel: 支持 demo_rate 字段', () => {
  const odds = [
    { id: 1, title: 'A', rate: 0, demo_rate: 50 },
    { id: 2, title: 'B', rate: 0, demo_rate: 50 },
  ];
  const result = drawLevel(odds, 'demo_rate');
  assert.ok(result);
  assert.ok([1, 2].includes(result.odds.id));
});

test('findOddsById: 按 ID 查找', () => {
  const odds = [
    { id: 100, title: 'A' },
    { id: 200, title: 'B' },
  ];
  assert.strictEqual(findOddsById(odds, 100).title, 'A');
  assert.strictEqual(findOddsById(odds, 200).title, 'B');
  assert.strictEqual(findOddsById(odds, 999), null);
});

test('drawPrizeInLevel: 从列表中选择一个', () => {
  const goods = [
    { id: 1, goods_name: 'A', rate: 100 },
    { id: 2, goods_name: 'B', rate: 100 },
    { id: 3, goods_name: 'C', rate: 100 },
  ];
  for (let i = 0; i < 100; i++) {
    const result = drawPrizeInLevel(goods);
    assert.ok(result);
    assert.ok([1, 2, 3].includes(result.id));
  }
});

test('drawPrizeInLevel: 空列表返回 null', () => {
  assert.strictEqual(drawPrizeInLevel([]), null);
});

test('drawPrizeInLevel: 单个元素总是返回它', () => {
  const goods = [{ id: 1, goods_name: 'A', rate: 100 }];
  for (let i = 0; i < 10; i++) {
    const result = drawPrizeInLevel(goods);
    assert.strictEqual(result.id, 1);
  }
});

test('drawPrizeInLevel: 排除 0 权重', () => {
  const goods = [
    { id: 1, goods_name: 'A', rate: 0 },
    { id: 2, goods_name: 'B', rate: 100 },
  ];
  for (let i = 0; i < 50; i++) {
    const result = drawPrizeInLevel(goods);
    assert.strictEqual(result.id, 2);
  }
});

test('drawPrizeInLevel: 全部 0 权重返回 null（无 fallback）', () => {
  const goods = [
    { id: 1, goods_name: 'A', rate: 0 },
    { id: 2, goods_name: 'B', rate: 0 },
  ];
  assert.strictEqual(drawPrizeInLevel(goods), null);
});
