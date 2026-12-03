// LOOP-R R06：regression-all 逐项 timeout 行为测试——挂死项被 SIGKILL、判不过、输出注明超时。
const { test } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'r06-regto-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'r06-dummy.db');

const { runItem } = require('../scripts/regression-all');

test('R06 (a) runItem 导出可测：正常命令 exit 0', () => {
  const r = runItem({ name: '回声', cmd: 'node -e "process.exit(0)"', cwd: process.cwd() });
  assert.strictEqual(r.code, 0);
});

test('R06 (b) 挂死项：REGRESSION_ITEM_TIMEOUT_MS 小值 → 被杀、exit≠0、输出注明超时', () => {
  const saved = process.env.REGRESSION_ITEM_TIMEOUT_MS;
  process.env.REGRESSION_ITEM_TIMEOUT_MS = '1500';
  try {
    const r = runItem({ name: '挂死样例', cmd: 'node -e "setInterval(()=>{},1000)"', cwd: process.cwd() });
    assert.notStrictEqual(r.code, 0, '超时项 exit≠0');
    assert.match(r.out, /超时.*强制终止|强制终止/, '输出注明超时终止');
  } finally {
    if (saved === undefined) delete process.env.REGRESSION_ITEM_TIMEOUT_MS; else process.env.REGRESSION_ITEM_TIMEOUT_MS = saved;
  }
}, { timeout: 60000 });

test('R06 (c) 失败命令：exit 码透传、stdout+stderr 都进 out', () => {
  const r = runItem({ name: '坏命令', cmd: 'node -e "console.error(\'to-stderr\'); process.exit(3)"', cwd: process.cwd() });
  assert.strictEqual(r.code, 3, 'exit 3 透传');
  assert.match(r.out, /to-stderr/, 'stderr 捕获');
});
