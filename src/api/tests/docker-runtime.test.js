/**
 * LOOP-M M23：Docker 运行时收口（G-130）——无 Docker 环境为 external_gate（CI 容器跑）。
 *   本机无 docker 二进制：以静态断言固化 Dockerfile/compose 的运行时纪律（L08/L09 已达标的形状）：
 *   - 非 root（USER node）、HEALTHCHECK /health、STOPSIGNAL SIGTERM、优雅停机（graceful-shutdown.test 既有）
 *   - 缺 env 拒绝启动：compose :? fail-fast（M20 交付）+ Dockerfile 不 COPY 秘密
 *   - MX_DB_PATH 指挂卷；不 COPY 受保护库目录
 *   - CI 模板（scripts/ci/matrix-docker.yml 既有）声明容器构建/启动/health/SIGTERM——真实容器跑归 CI
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
process.env.JWT_SECRET = 'm23-docker-runtime-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm23-dummy.db');

const dockerfile = fs.readFileSync(path.join(BASE, 'Dockerfile'), 'utf8');
const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
const ciDocker = fs.readFileSync(path.join(BASE, 'scripts', 'ci', 'matrix-docker.yml'), 'utf8');

test('M23 (a) Dockerfile 运行时纪律：非 root + HEALTHCHECK + SIGTERM + 无秘密 COPY', () => {
  assert.match(dockerfile, /USER\s+node/, '非 root 运行');
  assert.match(dockerfile, /HEALTHCHECK/, 'HEALTHCHECK 在位');
  assert.match(dockerfile, /STOPSIGNAL SIGTERM/, 'SIGTERM 停机信号（graceful-shutdown 承接）');
  // 不 COPY 秘密/受保护库
  assert.ok(!/^COPY.*(blindbox-mx\.db|\.env$)/m.test(dockerfile), '不 COPY 受保护库/.env');
  assert.match(dockerfile, /MX_DB_PATH/, 'MX_DB_PATH 声明（指挂卷）');
});

test('M23 (b) compose：缺 env 拒绝启动（fail-fast 三件）+ 数据/上传挂卷 + 仅内网 expose', () => {
  assert.match(compose, /\$\{JWT_SECRET:\?/, 'JWT_SECRET fail-fast');
  assert.match(compose, /\$\{CORS_ORIGIN:\?/, 'CORS_ORIGIN fail-fast');
  assert.match(compose, /\$\{PUBLIC_BASE_URL:\?/, 'PUBLIC_BASE_URL fail-fast');
  assert.match(compose, /\.\/data:\/app\/data/, '库文件挂卷');
  assert.match(compose, /expose:\s*\n\s*- "3000"/, '仅内网 expose（不直暴露宿主机）');
  assert.match(compose, /condition: service_healthy/, 'web 依赖 api 健康');
});

test('M23 (c) CI 容器矩阵声明：docker build + boot + health + G-90 形态（真实容器跑归 CI）', () => {
  for (const frag of ['docker build', 'docker run', String.raw`process\.exit\(90\)`, 'container boot OK']) {
    assert.ok(new RegExp(frag).test(ciDocker), `CI matrix-docker.yml 含 ${frag}`);
  }
});

test('M23 (d) 优雅停机既有断言零回归（graceful-shutdown.test 家族在 npm test 全量中）', () => {
  assert.ok(fs.existsSync(path.join(API, 'tests', 'graceful-shutdown.test.js')), 'graceful-shutdown.test 存在');
  assert.ok(fs.existsSync(path.join(API, 'tests', 'docker-image.test.js')), 'docker-image.test 存在');
});
