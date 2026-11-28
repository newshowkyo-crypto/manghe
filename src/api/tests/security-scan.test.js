/**
 * LOOP-L L70：依赖、镜像与供应链扫描（G-100）。
 *   ①secrets 形状发现（AKIA/sk-/PEM/长 Bearer/GitHub PAT）——合成样例命中、真实源码零发现；
 *   ②lockfile 完整性：package.json 依赖全在 lock；缺 lock 报告；
 *   ③Dockerfile 检查（非 root/curl|bash/COPY secrets）；
 *   ④例外表过期即发现（expires 判定）；⑤纯本地扫描无网络（收口决策不上传源码/凭证）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
const { runAll, scanSecrets, SECRET_RES } = require('../scripts/security-scan');

test('L70 (a) secrets 形状发现：五种形状样例全命中；普通代码不误报', () => {
  const samples = [
    'const k = "AKIAIOSFODNN7EXAMPLE";',
    'const k = "sk-proj-abcdefghijklmnopqrstuvwxyz123456";',
    'const pem = "-----BEGIN RSA PRIVATE KEY-----\\nMIIE";',
    'fetch(url, { headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiJ9abcdefghijklmnopqrstuvxyz012345" } });',
    'const pat = "github_pat_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234";',
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l70-sec-'));
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'lib', 'sample.js'), samples.join('\n'));
  const findings = scanSecrets(dir);
  assert.strictEqual(findings.length, 5, JSON.stringify(findings));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('L70 (b) 真实源码扫描干净：runAll 无 secret 发现（repo 现状——收口决策纯本地无网络）', () => {
  const { ok, findings } = runAll(API);
  const secrets = findings.filter((f) => f.kind === 'secret');
  assert.deepStrictEqual(secrets, [], '真实源码 secret 发现：' + JSON.stringify(secrets));
  const src = fs.readFileSync(path.join(API, 'scripts', 'security-scan.js'), 'utf8');
  assert.ok(!/fetch\(|https?:\/\//.test(src.replace(/\/\/[^\n]*|https?:\/\/[^\s"')]+/g, '')), '扫描器自身无网络调用（收口决策）');
});

test('L70 (c) 例外表过期即发现：EXCEPTED 带 expires 的形态支持', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'security-scan.js'), 'utf8');
  assert.ok(src.includes('expires'), '例外带过期日期字段');
  assert.ok(/new Date\(e\.expires\) <= new Date\(\)/.test(src), '过期判定存在');
});

test('L70 (d) Dockerfile 形态：多阶段非 root、无 curl|bash、无 COPY secrets（与 L08 断言同源）', () => {
  const df = fs.readFileSync(path.resolve(API, '../../Dockerfile'), 'utf8'); // base/Dockerfile
  assert.ok(/USER node/.test(df), '非 root');
  assert.ok(!/curl[^\n]*\|\s*bash/.test(df), '无 curl 管道 bash');
  assert.ok(!/COPY[^\n]*(secret|\.env\b)/.test(df), '无 COPY secrets');
});

test('L70 (e) CLI 形态：干净树 exit 0；注入 secret 后 exit 1', () => {
  // 真实源码（干净）
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/security-scan.js'], { cwd: API, stdio: 'pipe', env: { ...process.env } }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 0, '干净树 exit 0');
  // 注入
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l70-cli-'));
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'lib', 'bad.js'), 'const x = "AKIAIOSFODNN7EXAMPLE";');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ dependencies: {} }));
  try { execFileSync(process.execPath, ['scripts/security-scan.js', '--base-dir', dir], { cwd: API, stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 1, '注入 secret exit 1');
  fs.rmSync(dir, { recursive: true, force: true });
});
