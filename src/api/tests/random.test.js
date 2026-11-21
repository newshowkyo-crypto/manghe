/**
 * random.js 单元测试
 * R22-P2-01: 覆盖密码学安全随机源的正确性与分布均匀性
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { randomFloat, randomBelow, weightedIndex, randomToken } = require('../lib/random');

test('randomFloat: 返回 [0,1) 区间内的数', () => {
  for (let i = 0; i < 1000; i++) {
    const v = randomFloat();
    assert.ok(typeof v === 'number' && Number.isFinite(v), '必须是有限数');
    assert.ok(v >= 0 && v < 1, `超出 [0,1): ${v}`);
  }
});

test('randomFloat: 分布均匀（分桶检验）', () => {
  const buckets = new Array(10).fill(0);
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const b = Math.floor(randomFloat() * 10);
    buckets[Math.min(9, Math.max(0, b))]++;
  }
  const expected = N / 10;
  for (const b of buckets) {
    // 允许 ±15% 偏差（2 万次采样下足够宽松，同时能抓住严重偏斜）
    assert.ok(Math.abs(b - expected) / expected < 0.15, `分桶分布异常: ${buckets.join(',')}`);
  }
});

test('randomFloat: 连续调用不重复（非固定序列）', () => {
  const set = new Set();
  for (let i = 0; i < 100; i++) set.add(randomFloat());
  // 100 次全不相同的概率极高；若实现退化为常量或短周期序列会失败
  assert.ok(set.size > 95, `随机性不足，仅 ${set.size} 个不同值`);
});

test('randomBelow: 返回 [0,bound) 内整数', () => {
  for (let i = 0; i < 500; i++) {
    const v = randomBelow(7);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 7, `越界: ${v}`);
  }
});

test('randomBelow: 拒绝非法 bound', () => {
  assert.throws(() => randomBelow(0));
  assert.throws(() => randomBelow(-1));
  assert.throws(() => randomBelow(1.5));
});

test('weightedIndex: 单元素返回 0', () => {
  assert.strictEqual(weightedIndex([5]), 0);
});

test('weightedIndex: 全零权重抛错', () => {
  assert.throws(() => weightedIndex([0, 0, 0]), /NON_POSITIVE_TOTAL_WEIGHT/);
});

test('weightedIndex: 空数组抛错', () => {
  assert.throws(() => weightedIndex([]), /EMPTY_WEIGHTS/);
});

test('weightedIndex: 权重 0 的下标永不被选中', () => {
  const weights = [0, 1, 0, 3];
  const allowed = new Set([1, 3]);
  for (let i = 0; i < 500; i++) {
    assert.ok(allowed.has(weightedIndex(weights)), `选中了零权重下标: ${weightedIndex(weights)}`);
  }
});

test('weightedIndex: 分布与权重成比例', () => {
  const weights = [10, 30, 60];
  const counts = [0, 0, 0];
  const N = 30000;
  for (let i = 0; i < N; i++) counts[weightedIndex(weights)]++;
  const total = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    const expected = N * (weights[i] / total);
    assert.ok(Math.abs(counts[i] - expected) / expected < 0.1,
      `权重 ${weights[i]} 分布偏移过大: 期望 ${expected.toFixed(0)} 实际 ${counts[i]}`);
  }
});

test('randomToken: 长度与字符集正确', () => {
  const t = randomToken(12);
  assert.strictEqual(t.length, 12);
  assert.ok(/^[a-z0-9]+$/.test(t), `含非法字符: ${t}`);
});

test('randomToken: 两次生成不同', () => {
  const seen = new Set();
  for (let i = 0; i < 50; i++) seen.add(randomToken(16));
  assert.ok(seen.size >= 49, `碰撞过多，随机性不足: ${seen.size}`);
});
