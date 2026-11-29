// LOOP-O O01：本地基线盘点工具——行为测试（先于/伴随实现，双向自测）。
// 卡面：baseline 必须是真实探测（真实退出码），不能静态伪造；protected DB 只取元数据指纹。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'o01-baseline-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'o01-dummy.db');

const API = path.resolve(__dirname, '..');
const { buildBaseline, probe, protectedDbFingerprint } = require('../scripts/loop-o-baseline.cjs');

test('O01 (a) baseline 形状：环境事实齐全且真实（node/npm/平台/两仓 HEAD/lockfile hash）', () => {
  const b = buildBaseline();
  // node/npm 真实
  assert.strictEqual(b.node.version, process.version, 'node 版本取自 process.version');
  assert.ok(b.node.npm && b.node.npm.version, 'npm 版本探测非空');
  assert.match(b.node.npm.version, /^\d+\.\d+\.\d+/, 'npm 语义版本');
  // 平台
  assert.strictEqual(b.platform.isWindows, process.platform === 'win32');
  // 双仓 HEAD 都是 40 位 hex
  for (const [name, r] of Object.entries(b.repos)) {
    assert.match(r.head || '', /^[0-9a-f]{40}$/, `${name} HEAD 是完整哈希`);
    assert.ok(typeof r.dirtyCount === 'number', `${name} dirtyCount 数字`);
    assert.ok(Array.isArray(r.dirtyFiles), `${name} dirtyFiles 数组`);
  }
  // lockfile hash：三端 sha256 hex
  for (const [k, v] of Object.entries(b.lockfileHashes)) {
    assert.ok(v, `lockfile ${k} 存在`);
    assert.match(v.sha256, /^[0-9a-f]{64}$/, `${k} sha256`);
    assert.ok(v.size > 1000, `${k} 大小合理`);
  }
  // 生成时间真实（本次运行前后 1 分钟内）
  const dt = Date.now() - new Date(b.generatedAt).getTime();
  assert.ok(dt >= 0 && dt < 60000, 'generatedAt 是当前时刻');
});

test('O01 (b) 探测真实：bash 存在时 available=true 且 evidence 含版本号；不存在时 missing=true 不抛异常', () => {
  const bashP = probe('bash', ['--version']);
  // 探测结果必须与真实环境一致：本机 Git Bash 有 bash → available；evidence 是命令真实输出
  assert.strictEqual(bashP.available, bashP.exitCode === 0, 'available 与退出码一致');
  if (bashP.available) assert.match(bashP.evidence, /version|GNU/i, 'evidence 是真实输出');
  // 不存在的命令：ENOENT 捕获，不抛、不伪造
  const ghost = probe('o01-ghost-command-xyz', ['--version']);
  assert.strictEqual(ghost.available, false);
  assert.strictEqual(ghost.missing, true, 'ENOENT → missing');
  assert.strictEqual(ghost.exitCode, null);
});

test('O01 (c) probe 不经 shell：探测命令缺失不影响 baseline 生成（Windows 无 bash 也必须产出全形状 JSON）', () => {
  const b = buildBaseline();
  // 缺失的探测不抛异常且形状完整——blocked-environment 语义的机器可读基础
  for (const [name, p] of Object.entries(b.probes)) {
    assert.ok(p && typeof p.available === 'boolean', `${name} 探测形状完整`);
    if (!p.available) assert.ok(p.missing === true || p.exitCode !== 0, `${name} 缺失/失败有真实原因`);
  }
  // Docker/WSL/nginx 探测结果如实记录（本机缺失 → available=false，不得伪造成 true）
  for (const k of ['docker', 'nginx']) {
    if (b.probes[k].available) assert.ok(b.probes[k].evidence, `${k} available 时有证据`);
  }
});

test('O01 (d) protected DB 指纹：只取元数据（size+sha256），字段里没有内容读取痕迹', () => {
  const fp = protectedDbFingerprint();
  assert.ok(fp.exists, '受保护库存在（缺失本身是异常）');
  assert.match(fp.sha256, /^[0-9A-F]{64}$/, 'sha256 大写 hex');
  assert.ok(fp.size > 0, 'size 真实');
  assert.strictEqual(fp.accessedContent, false, '显式声明未读内容');
  assert.ok(!('rows' in fp) && !('tables' in fp), '无任何库内容字段');
});

test('O01 (e) 反向：probe 对返回非零的命令 available=false（不能把失败包装成成功）', () => {
  const fail = probe(process.execPath, ['-e', 'process.exit(3)']);
  assert.strictEqual(fail.available, false, 'exit 3 → available=false');
  assert.strictEqual(fail.exitCode, 3, '真实退出码透传');
});
