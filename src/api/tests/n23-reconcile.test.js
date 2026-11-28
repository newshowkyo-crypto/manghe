// LOOP-N N23：readiness/env-schema/Compose/GO-LIVE 四方对账——运行时键与四份单一清单互相对账（无漂移）。
// 卡面：运行时键、readiness、输入校验、Compose、GO-LIVE 文档一一对账。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'n23-reconcile-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n23-dummy.db');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const DOCS = path.resolve(BASE, '..', 'docs');

/** 运行时键（index.js/config 实际读取）：扫 src/api 全部运行时源码 process.env.X 引用 */
function runtimeEnvKeys() {
  const keys = new Set();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; } // 全部子目录（lib/routes/services/middleware/config/psp-gateway/3pl/capi…）
      if (!/\.(js|cjs)$/.test(e.name) || /[\\/](scripts|migrations|tests)[\\/]/.test(p)) continue;
      const src = fs.readFileSync(p, 'utf8');
      for (const m of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]{2,})/g)) keys.add(m[1]);
    }
  };
  walk(path.join(BASE, 'src/api'));
  return keys;
}

test('N23 (a) Compose 注入键 ⊆ 运行时键 ∪ 守卫键：compose 不注入运行时不读的键（漂移=告警）', () => {
  const runtime = runtimeEnvKeys();
  const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  const composeKeys = [...compose.matchAll(/^\s+- ([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]);
  const knownGuard = new Set(['NODE_ENV', 'PORT', 'MX_DB_PATH', 'HOST']); // 运行时经 lib/db/start.js 读的形态
  const orphan = composeKeys.filter((k) => !runtime.has(k) && !knownGuard.has(k));
  // VAPID_* / FX_URL 等按分支读取的键允许——只对「完全无引用」的键报错
  const trulyOrphan = orphan.filter((k) => {
    // 在整个 src/api（含 readiness-core 的 mockReasons 等运行时引用）再搜一次字面
    let found = false;
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { walk(p); continue; } if (!/\.(js|cjs)$/.test(e.name) || /[\\/](migrations|tests)[\\/]/.test(p)) continue; if (fs.readFileSync(p, 'utf8').includes(k)) found = true; } };
    walk(path.join(BASE, 'src/api'));
    return !found;
  });
  assert.deepStrictEqual(trulyOrphan, [], 'compose 注入了运行时完全未读的键: ' + trulyOrphan.join(','));
});

test('N23 (b) 运行时必需键 ⊆ Compose 注入键：index/config 读的密钥类键 compose 必须提供（缺=启动炸）', () => {
  const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  for (const k of ['JWT_SECRET', 'CORS_ORIGIN', 'PUBLIC_BASE_URL', 'MX_PSP_SECRET', 'CALLBACK_SECRET']) {
    assert.ok(compose.includes(`- ${k}=`), `compose 注入 ${k}（运行时必需）`);
  }
});

test('N23 (c) validate-go-live-inputs 清单 ⊆ readiness/Compose 语义：env 校验清单键与 compose 注入键对账', () => {
  const { ENV_ITEMS } = require('../scripts/validate-go-live-inputs');
  const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  const missing = ENV_ITEMS.filter((i) => !['PAYOUT_MODE', 'SMS_PROVIDER', 'PAYOUT_PROVIDER'].includes(i.key) && !compose.includes(`- ${i.key}=`)).map((i) => i.key);
  // 条件键（when 依赖 PAYOUT_MODE/SMS_PROVIDER）允许只在 readiness 分支校验——非条件键必须在 compose 有注入位
  const unconditional = missing.filter((k) => !ENV_ITEMS.find((i) => i.key === k).when);
  assert.deepStrictEqual(unconditional, [], '非条件 env 校验键 compose 缺注入位: ' + unconditional.join(','));
});

test('N23 (d) GO-LIVE 15 步命令引用的脚本全部存在（第 4/5/6/7/15 步与 readiness/校验/备份恢复对账）', () => {
  const gl = fs.readFileSync(path.join(DOCS, 'GO-LIVE.md'), 'utf8');
  for (const f of ['src/api/scripts/init-mx-db.js', 'src/api/scripts/backup-db.js', 'src/api/scripts/restore.js',
    'src/api/scripts/commercial-readiness.js', 'src/api/scripts/validate-go-live-inputs.js',
    'src/api/scripts/go-live-dry-run.sh', 'src/api/scripts/go-live-dry-run.ps1']) {
    assert.ok(fs.existsSync(path.join(BASE, f)), f + ' 存在');
    assert.ok(gl.includes(f.split('/').pop()), `GO-LIVE 引用 ${path.basename(f)}`);
  }
  // 9 gates 数字三方一致（dry-run 共享模块 = external-gate-report = GO-LIVE 文本）
  const { GATES } = require('../scripts/lib/go-live-steps');
  const { GATES: reportGates } = require('../scripts/external-gate-report');
  assert.strictEqual(GATES.length, reportGates.length, `dry-run ${GATES.length} = report ${reportGates.length}`);
  assert.match(gl, new RegExp(`${GATES.length} external gates`), 'GO-LIVE 文本数字');
});

test('N23 (e) readiness 键对账：readiness-core 的检查键覆盖 compose 模式开关（mock 类）', () => {
  const readinessSrc = fs.readFileSync(path.join(API, 'scripts', 'readiness-core.js'), 'utf8');
  const compose = fs.readFileSync(path.join(BASE, 'docker-compose.yml'), 'utf8');
  for (const k of ['TRACK_MOCK', 'DLOCAL_MOCK', 'MX_PSP_MOCK', 'TPL_MODE', 'PAYOUT_MODE', 'SMS_PROVIDER']) {
    assert.ok(compose.includes(`- ${k}=`), `compose 注入模式开关 ${k}`);
    assert.ok(readinessSrc.includes(k), `readiness-core 对账 ${k}`);
  }
});
