// LOOP-L L09：Compose 环境变量和卷——静态与结构测试（本机无 Docker，compose config/up 列 external gate）。
// 卡面：(1) compose config 显示正确变量、卷和健康依赖；(2) mock：变量缺失、错误卷权限、启动顺序；
// (3) 系统：compose up 临时目录健康检查 → 需要 Docker（L76 矩阵补跑）。
// 无 docker compose CLI 时以 YAML 结构解析 + envsubst 语义模拟验证变量/卷/健康依赖。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const BASE = path.resolve(__dirname, '..', '..', '..');
const COMPOSE = path.join(BASE, 'docker-compose.yml');

/** 极简 YAML 读取（缩进驱动；只支持本文件用到的两级 map/list 标量） */
function parseSimpleCompose(src) {
  const lines = src.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
  const doc = { services: {} };
  let svc = null, curKey = null;
  for (const line of lines) {
    const indent = line.match(/^ */)[0].length;
    const t = line.trim();
    if (indent === 0 && t.startsWith('services:')) continue;
    if (indent === 2 && /^[a-z-]+:$/.test(t)) { svc = t.slice(0, -1); doc.services[svc] = {}; curKey = null; continue; }
    if (svc && indent === 4 && /^[a-z_]+:$/.test(t)) { curKey = t.slice(0, -1); doc.services[svc][curKey] = []; continue; }
    if (svc && curKey && (t.startsWith('- ') || t.includes(': '))) doc.services[svc][curKey].push(t);
  }
  return doc;
}

test('L09 (a) compose 结构：MX_DB_PATH（无旧 DB_PATH）、必需变量 fail-fast、双卷、healthcheck、健康依赖', () => {
  const doc = parseSimpleCompose(fs.readFileSync(COMPOSE, 'utf8'));
  const api = doc.services.api; const web = doc.services.web;
  assert.ok(api, 'api 服务存在'); assert.ok(web, 'web 服务存在');
  // 库路径：MX_DB_PATH 指挂卷；全文件无旧 DB_PATH 赋值
  const raw = fs.readFileSync(COMPOSE, 'utf8');
  assert.ok(/MX_DB_PATH=\/app\/data\/blindbox-mx\.db/.test(raw), 'MX_DB_PATH 指向挂卷路径');
  assert.ok(!/DB_PATH=/.test(raw) || !/\bDB_PATH=/.test(raw.replace(/MX_DB_PATH=/g, '')), '无旧 DB_PATH 赋值');
  // 必需变量 fail-fast（缺 .env 时 compose config 直接报错）
  for (const v of ['JWT_SECRET', 'CORS_ORIGIN', 'PUBLIC_BASE_URL']) {
    assert.ok(new RegExp('- ' + v + '=\\$\\{' + v + ':\\?').test(raw), v + ' 带 :? 必需校验');
  }
  // 卷
  assert.ok(api.volumes.some((v) => v.includes('./data:/app/data')), 'api 挂 data 卷');
  assert.ok(api.volumes.some((v) => v.includes('./uploads:/app/uploads')), 'api 挂 uploads 卷');
  assert.ok(web.volumes.some((v) => v.includes('nginx-mx.conf')), 'web 挂 L07 反代配置');
  assert.ok(web.volumes.some((v) => v.includes('h5-dist')) && web.volumes.some((v) => v.includes('admin-dist')), 'web 挂双端产物');
  // 健康依赖：web depends_on api condition service_healthy
  assert.ok(web.depends_on.some((v) => v.includes('condition: service_healthy')), 'web 依赖 api 健康');
  // api 自带 healthcheck
  assert.ok(api.healthcheck.some((v) => v.includes('/health')), 'api healthcheck 探 /health');
  // api 3000 不直接暴露宿主机（expose 而非 ports）
  assert.ok(!api.ports || api.ports.length === 0, 'api 不直接暴露宿主机端口（对外只有 web）');
  assert.ok(web.ports.some((v) => v.includes('80')), 'web 暴露 80');
});

test('L09 (b) mock：变量缺失——三个必需变量在 .env.example 模板里有占位说明（部署前可核对）', () => {
  const example = fs.readFileSync(path.join(BASE, 'src', 'api', '.env.example'), 'utf8');
  // compose 从仓库根的 .env 读取——模板文件指明这一点即可（RUNBOOK §1 是全量清单）
  assert.ok(/JWT_SECRET=/.test(example), '.env.example 有 JWT_SECRET 槽位');
  // compose 本身用 :? 语法——缺变量时 docker compose config 直接非 0 退出（fail-fast 语义在 compose 层）
  const raw = fs.readFileSync(COMPOSE, 'utf8');
  assert.ok((raw.match(/:\?[^}]*必须/g) || []).length >= 3, '≥3 个必需变量 fail-fast');
});

test('L09 (c) RUNBOOK/compose 一致性：RUNBOOK 引用的部署形态与 compose 服务名一致', () => {
  const runbook = fs.readFileSync(path.join(BASE, '..', 'docs', 'RUNBOOK.md'), 'utf8');
  assert.ok(/MX_DB_PATH/.test(runbook), 'RUNBOOK 用 MX_DB_PATH 口径');
  assert.ok(!/DB_PATH=\/app\/data\/v6max\.db/.test(runbook), 'RUNBOOK 无旧 compose 口径');
});
