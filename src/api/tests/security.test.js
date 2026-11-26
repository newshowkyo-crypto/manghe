/**
 * security.js 单元测试
 * P2-06: 安全加固验证
 */
const { test } = require('node:test');
const assert = require('node:assert');
const {
  generateSecret,
  sanitizeError,
  escapeHtml,
  sanitizeObject,
  isValid,
} = require('../lib/security');

test('generateSecret: 生成64字节随机hex', () => {
  const secret = generateSecret();
  assert.strictEqual(secret.length, 128); // 64 bytes = 128 hex chars
  assert.match(secret, /^[0-9a-f]+$/);
});

test('generateSecret: 每次生成不同', () => {
  const s1 = generateSecret();
  const s2 = generateSecret();
  assert.notStrictEqual(s1, s2);
});

test('sanitizeError: 生产环境隐藏内部错误', () => {
  const err = new Error('Database connection failed at 192.168.1.100');
  const result = sanitizeError(err, true);
  assert.strictEqual(result, 'Error interno del servidor'); // N27：中文文案译西语（G-61）
  assert.ok(!result.includes('192.168.1.100'));
});

// R22-P1-05: 原实现开发环境直接回传 err.message，会泄露表名/列名/SQL 片段。
// 现改为任何环境都只透出白名单业务错误的固定文案，其余统一为通用提示。
test('sanitizeError: 非白名单错误在任何环境都返回通用提示', () => {
  const err = new Error('Database connection failed');
  assert.strictEqual(sanitizeError(err, false), 'Error interno del servidor'); // N27
  assert.strictEqual(sanitizeError(err, true), 'Error interno del servidor'); // N27
  // SQLite 结构信息不得外泄
  const sqlErr = new Error('no such column: member_task.reward_value');
  assert.strictEqual(sanitizeError(sqlErr, false), 'Error interno del servidor'); // N27
  assert.ok(!sanitizeError(sqlErr, false).includes('member_task'));
});

test('sanitizeError: 映射已知安全错误', () => {
  const err = new Error('INSUFFICIENT_BALANCE');
  const result = sanitizeError(err, true);
  assert.strictEqual(result, 'Saldo insuficiente.'); // N27：中文文案译西语（G-61）
});

test('escapeHtml: 转义 XSS 字符', () => {
  assert.strictEqual(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;&#x2F;script&gt;');
  assert.strictEqual(escapeHtml('" onclick="evil'), '&quot; onclick&#x3D;&quot;evil');
  assert.strictEqual(escapeHtml("'<img src=x onerror=alert(1)>"), '&#39;&lt;img src&#x3D;x onerror&#x3D;alert(1)&gt;');
  assert.strictEqual(escapeHtml('`=`'), '&#x60;&#x3D;&#x60;');
});

test('escapeHtml: 处理非字符串输入', () => {
  assert.strictEqual(escapeHtml(null), '');
  assert.strictEqual(escapeHtml(undefined), '');
  assert.strictEqual(escapeHtml(123), '');
  assert.strictEqual(escapeHtml({}), '');
});

test('sanitizeObject: 深度净化对象', () => {
  const input = {
    name: '<script>alert(1)</script>',
    nested: {
      content: '" onclick="evil',
      safe: 'normal text',
    },
    arr: ['<b>bold</b>', 'safe'],
  };
  const result = sanitizeObject(input);
  assert.strictEqual(result.name, '&lt;script&gt;alert(1)&lt;&#x2F;script&gt;');
  assert.strictEqual(result.nested.content, '&quot; onclick&#x3D;&quot;evil');
  assert.strictEqual(result.nested.safe, 'normal text');
  assert.strictEqual(result.arr[0], '&lt;b&gt;bold&lt;&#x2F;b&gt;');
  assert.strictEqual(result.arr[1], 'safe');
});

test('sanitizeObject: 保留非字符串类型', () => {
  const input = {
    num: 123,
    bool: true,
    nil: null,
    undef: undefined,
  };
  const result = sanitizeObject(input);
  assert.strictEqual(result.num, 123);
  assert.strictEqual(result.bool, true);
  assert.strictEqual(result.nil, null);
  assert.strictEqual(result.undef, undefined);
});
