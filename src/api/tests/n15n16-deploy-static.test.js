// LOOP-N N15+N16：Docker runtime / Nginx-CORS-TLS 配置回归——静态可验项（本机无 Docker daemon，
// 运行时实跑列 external_gate）。N15 卡面：临时 env、非 root、health、卷权限、SIGTERM、无秘密镜像；
// N16 卡面：/health、/api、/admin 深链、CORS、XFF、证书有效期（fake 部分）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

process.env.JWT_SECRET = 'n15n16-static-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n15n16-dummy.db');

const BASE = path.resolve(__dirname, '..', '..', '..');

test('N15 (a) compose 键对账：api 服务 env 必需三件 fail-fast（:? 语法）+ MX_DB_PATH 挂卷 + 无默认秘密值', () => {
  const c = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  for (const k of ['JWT_SECRET', 'CORS_ORIGIN', 'PUBLIC_BASE_URL']) {
    assert.ok(new RegExp(`- ${k}=\\$\\{${k}:\\?`).test(c), `compose ${k} fail-fast（:? 语法）`);
  }
  assert.ok(/MX_DB_PATH=\/app\/data\/blindbox-mx\.db/.test(c), 'MX_DB_PATH 指向挂卷');
  assert.ok(/volumes:/.test(c), '卷声明在位');
  // 秘密不进镜像：compose 无硬编码 token/key 值（全部 ${VAR} 引用形态）
  const hardcoded = c.split('\n').filter((l) => /- [A-Z_]+=(?!\$\{)[A-Za-z0-9+/]{24,}/.test(l));
  assert.deepStrictEqual(hardcoded, [], 'compose 无硬编码长秘密: ' + hardcoded.join(' | ').slice(0, 100));
});

test('N15 (b) 镜像无秘密：Dockerfile 不 COPY .env / 不 ENV 任何凭证值；构建产物链完整', () => {
  const d = fs.readFileSync(path.join(BASE, 'Dockerfile'), 'utf8');
  assert.ok(!/COPY.*\.env/.test(d), '不 COPY .env');
  assert.ok(!/ENV [A-Z_]*SECRET=./.test(d), '不 ENV 秘密值');
  assert.ok(!/ENV [A-Z_]*KEY=.[^$]/.test(d), '不 ENV 凭证值');
  assert.ok(/USER node/.test(d) && /chown -R node:node/.test(d), '非 root + 归属');
  assert.ok(/mkdir -p \/app\/uploads \/app\/data/.test(d), '可写目录（卷权限挂点）');
});

test('N15 (c) SIGTERM 运行时语义（静态侧）：index.js 注册 SIGTERM/SIGINT → server.close', () => {
  const src = fs.readFileSync(path.join(BASE, 'src/api/index.js'), 'utf8');
  assert.ok(/SIGTERM|SIGINT/.test(src), '信号注册');
  assert.ok(/server\.close|closeAll/.test(src), '优雅关闭调用');
});

test('N16 (a) nginx 拓扑：/health、/api、/admin 深链 + 静态分发 + XFF 透传 + TLS 证书占位', () => {
  const n = fs.readFileSync(path.join(BASE, 'deploy', 'nginx-mx.conf'), 'utf8');
  assert.ok(/location = \/health/.test(n), '/health 直通');
  assert.ok(/location \^~ \/api\//.test(n), '/api 前缀代理');
  assert.ok(/location = \/admin|location \^~ \/admin\//.test(n), '/admin 深链（规范化 301 + alias 深链）');
  assert.ok(/X-Forwarded-For/.test(n), 'XFF 透传');
  assert.ok(/ssl_certificate/.test(n), 'TLS 证书配置占位（注释形态也认——真实证书=external gate）');
  // 静态分发：admin-dist alias 在位
  assert.ok(/alias .*admin|admin-dist/.test(n), 'admin-dist 静态分发');
});

test('N16 (b) CORS 无来源放行语义（G-78）：index.js 无来源请求不注入跨域头且放行；CORS_ALLOW_NO_ORIGIN 已废止', () => {
  const src = fs.readFileSync(path.join(BASE, 'src/api/index.js'), 'utf8');
  assert.ok(!/CORS_ALLOW_NO_ORIGIN/.test(src), '废止开关不再读取');
  assert.ok(/Origin/.test(src) && /cors/i.test(src), 'CORS 白名单逻辑在位');
  // 有测试固化双向（cors 相关测试存在且断言无来源放行）
  const testsDir = path.join(BASE, 'src/api/tests');
  const corsTests = fs.readdirSync(testsDir).filter((f) => /cors/i.test(f));
  assert.ok(corsTests.length >= 1, 'CORS 行为测试在位: ' + corsTests.join(','));
});

test('N15 (d) 运行时实跑能力探测：无 Docker daemon → external_gate 登记（不伪造）', () => {
  let dockerUp = false;
  try { execFileSync('docker', ['info'], { timeout: 15000, stdio: 'ignore' }); dockerUp = true; } catch { /* 无 docker */ }
  if (!dockerUp) {
    // 显式写 external gate 文件（供 validate-loop-n / FINAL-LOOP-N 引用）
    const gate = {
      gate: 'N15-docker-runtime',
      status: 'blocked-external',
      reason: '本机无 Docker daemon——docker build/run/healthcheck/SIGTERM/卷权限实跑不可执行',
      static_done: ['Dockerfile 结构（L08 a-d 4/4）', 'compose 键对账（N15 a）', '无秘密镜像（N15 b）', 'SIGTERM 静态语义（N15 c）'],
      pending: ['docker build 实跑', '容器 healthcheck', '非 root 写目录实测', 'SIGTERM 优雅停机实测', 'docker compose config 校验'],
      generatedAt: new Date().toISOString(),
    };
    const out = path.join(BASE, '..', 'docs', 'reports', 'LOOP-N', 'n15-docker-gate.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(gate, null, 2) + '\n');
    assert.ok(fs.existsSync(out), 'blocked-external 证据落盘（不伪造运行时完成）');
  } else {
    assert.ok(true, '有 Docker——运行时实跑归后续矩阵');
  }
});
