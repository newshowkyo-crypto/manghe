/**
 * secret.js 单元测试
 * R22-P0-03: 确保密钥解析绝不回退到硬编码默认值
 */
const { test } = require('node:test');
const assert = require('node:assert');
const { resolveJwtSecret } = require('../lib/secret');

const ORIGINAL = process.env.JWT_SECRET;

test('resolveJwtSecret: 未配置时抛错（不回退默认值）', () => {
  delete process.env.JWT_SECRET;
  assert.throws(() => resolveJwtSecret(), /JWT_SECRET/);
});

test('resolveJwtSecret: 拒绝模板占位符', () => {
  delete process.env.JWT_SECRET;
  const weak = [
    'your-jwt-secret-here',
    'your-secret-key-change-this',
    'default-secret-change-this',
    'change-this',
    'changeme',
  ];
  for (const w of weak) {
    assert.throws(() => resolveJwtSecret(w), /marcador de plantilla/, `应拒绝占位符: ${w}`); // N27：中文文案译西语（G-61）
  }
});

test('resolveJwtSecret: 拒绝过短密钥', () => {
  delete process.env.JWT_SECRET;
  assert.throws(() => resolveJwtSecret('short'), /menos de 16 caracteres/); // N27：中文文案译西语（G-61）
  assert.throws(() => resolveJwtSecret('a'.repeat(15)), /menos de 16 caracteres/); // N27
});

test('resolveJwtSecret: 接受足够长的随机密钥', () => {
  const good = 'a'.repeat(16);
  assert.strictEqual(resolveJwtSecret(good), good);
});

test('resolveJwtSecret: 优先使用环境变量', () => {
  process.env.JWT_SECRET = 'x'.repeat(32);
  assert.strictEqual(resolveJwtSecret(), 'x'.repeat(32));
});

test('resolveJwtSecret: 显式传参覆盖环境变量', () => {
  process.env.JWT_SECRET = 'y'.repeat(32);
  const explicit = 'z'.repeat(32);
  assert.strictEqual(resolveJwtSecret(explicit), explicit);
});

// 恢复环境，避免影响其他测试文件
test('恢复 JWT_SECRET 环境变量', () => {
  if (ORIGINAL === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = ORIGINAL;
});
