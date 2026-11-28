/**
 * LOOP-M M22：Nginx 域名/TLS 参数化收口（G-129）。
 *   - 域名/TLS 参数化：server_name/证书路径集中在 conf 顶部可替换段（一处改域名）；证书行默认注释
 *     （无证书时 nginx -t 不炸——上线时取消注释），HTTP 80 → 301 https 保留
 *   - health JSON：= /health 精确前缀在位（禁静态吞）；admin 深链回壳；XFF 覆盖（L13/L15 信任边界）
 *   - PUBLIC_BASE_URL/CORS 联动：RUNBOOK 记录三处一致（nginx server_name ↔ PUBLIC_BASE_URL ↔ CORS_ORIGIN）
 *   - 静态断言 + （有 nginx 时）nginx -t 语法校验；真实域名/证书 smoke 为 external gate
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
process.env.JWT_SECRET = 'm22-nginx-tls-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm22-dummy.db');

const nginx = fs.readFileSync(path.join(BASE, 'deploy', 'nginx-mx.conf'), 'utf8');
const proxy = fs.readFileSync(path.join(BASE, 'deploy', 'proxy-mx.conf'), 'utf8');

test('M22 (a) 域名/TLS 参数化段：server_name 占位集中 + 证书行注释形态（无证书 nginx -t 不炸）', () => {
  // 参数化段说明与占位域名单一形态
  const serverNames = nginx.match(/server_name [^;]+;/g) || [];
  assert.ok(serverNames.length >= 2, '两个 server 块（80+443）：' + JSON.stringify(serverNames));
  assert.ok(serverNames.every((s) => s.includes('ejemplo.mx')), '占位域名统一（替换点）');
  // 证书行默认注释——无证书检出 nginx -t 也能过
  assert.match(nginx, /#\s*ssl_certificate/, '证书行注释形态');
  assert.match(nginx, /ssl_protocols TLSv1\.2 TLSv1\.3/, 'TLS 协议版本');
  // HTTPS 强制
  assert.match(nginx, /return 301 https:\/\//, '80 → 301 https');
});

test('M22 (b) health JSON / admin 深链 / XFF 覆盖 / 动态前缀在位（拓扑零回归）', () => {
  for (const frag of ['location = /health', 'location ^~ /api/', 'location ^~ /s2s/', 'location ^~ /share/',
    'location = /admin', 'location /admin/']) {
    assert.ok(nginx.includes(frag), 'nginx-mx.conf 含 ' + frag);
  }
  // XFF 覆盖在 proxy-mx.conf（include 进主 conf）——不信任客户端伪造（L13/L15）
  assert.match(proxy, /proxy_set_header\s+X-Forwarded-For\s+\$remote_addr/, 'XFF 由 $remote_addr 覆盖');
  assert.match(proxy, /proxy_set_header\s+X-Forwarded-Proto\s+\$scheme/, 'Proto 传真实 scheme');
  assert.doesNotMatch(proxy, /proxy_set_header\s+X-Forwarded-For\s+\$http_x_forwarded_for/, '不透传客户端 XFF');
});

test('M22 (c) 三处一致联动记录：RUNBOOK 记 server_name ↔ PUBLIC_BASE_URL ↔ CORS_ORIGIN 一致性要求', () => {
  const runbook = fs.readFileSync(path.join(BASE, '..', 'docs', 'RUNBOOK.md'), 'utf8');
  assert.match(runbook, /PUBLIC_BASE_URL/, 'RUNBOOK 记 PUBLIC_BASE_URL');
  assert.match(runbook, /CORS_ORIGIN/, 'RUNBOOK 记 CORS_ORIGIN');
  assert.match(runbook, /server_name|ejemplo\.mx/, 'RUNBOOK 记 nginx 域名替换点');
});

test('M22 (d) nginx -t 语法校验（有 nginx 二进制时实跑临时 conf；无则记录）', () => {
  const { execFileSync } = require('child_process');
  let hasNginx = true;
  try { execFileSync('nginx', ['-v'], { stdio: 'pipe' }); } catch { hasNginx = false; }
  if (!hasNginx) return; // 无 nginx：静态断言已覆盖；真实 smoke 归 external gate
  // 临时 conf：把证书行仍保持注释（可加载），prefix 指向临时目录
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'm22-ng-'));
  const conf = nginx.replace(/# ssl_certificate/g, '# ssl_certificate'); // 证书注释保持
  fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'nginx.conf'), `pid ${dir.replace(/\\/g, '/')}/nginx.pid;\nevents {}\nhttp {\n  access_log off;\n  client_body_temp_path ${dir.replace(/\\/g, '/')}/ct;\n  proxy_temp_path ${dir.replace(/\\/g, '/')}/pt;\n  ${conf.replace(/^#.*$/gm, '').replace(/\n{2,}/g, '\n')}\n}\n`);
  let ok = false;
  try { execFileSync('nginx', ['-t', '-c', path.join(dir, 'nginx.conf'), '-p', dir + '/'], { stdio: 'pipe' }); ok = true; } catch (e) { console.log('nginx -t 输出：', String(e.stderr || e.message).slice(0, 200)); }
  assert.ok(ok, 'nginx -t 通过');
});
