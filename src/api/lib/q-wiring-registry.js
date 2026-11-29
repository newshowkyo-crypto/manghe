/**
 * LOOP-Q Q05：运行时接线审计登记表——扫描 routes/lib/services/middleware 的全部
 * process.env.<KEY> 读取，按 Q01 契约分类：
 *   resolver       —— 经 credential-resolver/resolveRuntime 读取（vault-aware，Q06–Q12 接线面）
 *   direct-env     —— 直接读 env（只允许部署控制/routing/URL/flag 键与 server-only 键）
 *   server-only-lazy —— 服务器边界键（JWT/MX_DB_PATH 等）的启动期/惰性读取（合法）
 * SECRET_ENV_KEYS：契约 vault 面（与 q-contract 对账）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const API = path.resolve(__dirname, '..');

const SECRET_ENV_KEYS = [
  'DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
  'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
  'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
  'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY',
  'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'FX_URL',
  'CALLBACK_SECRET', 'TPL_CALLBACK_SECRET', 'MX_PSP_SECRET', 'INTERNAL_API_KEY',
];

const RUNTIME_DIRS = ['routes', 'lib', 'services', 'middleware', 'config'];
const ENTRY_FILES = ['index.js'];

/** 递归收集运行时文件（相对 API 目录） */
function listRuntimeFiles() {
  const files = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(p, r);
      else if (e.name.endsWith('.js')) files.push(r);
    }
  };
  for (const dir of RUNTIME_DIRS) {
    const abs = path.join(API, dir);
    if (fs.existsSync(abs)) walk(abs, dir);
  }
  for (const f of ENTRY_FILES) {
    if (fs.existsSync(path.join(API, f))) files.push(f);
  }
  return files;
}

/** 判定模式：文件里有 resolver 调用（resolveRuntime/readRuntime/credential-resolver）且该键从 resolver 出 → resolver；
 *  否则 direct-env。server-only 键（边界面）→ server-only-lazy。 */
// 卫生守卫（检查 env 值是否不安全/缺失）——不是密钥消费者，保留 direct-env 语义
const GUARD_FILES = new Set(['lib/mock-guard.js', 'lib/prod-startup-check.js', 'lib/db.js', 'lib/secret.js', 'middleware/auth.js', 'middleware/admin-auth.js']);

function modeForKey(fileRel, key, srcMap) {
  const storage = storageOf(key);
  if (storage === 'server-only') return 'server-only-lazy';
  if (GUARD_FILES.has(fileRel)) return 'direct-env';
  const src = srcMap.get(fileRel) || '';
  const usesResolver = /resolveRuntime\s*\(|readRuntime\s*\(|credential-resolver/.test(src);
  if (usesResolver) return 'resolver';
  return 'direct-env';
}

const SERVER_ONLY_SET = new Set(['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'DB_PATH', 'NODE_ENV', 'PORT', 'HOST',
  'TRUST_PROXY_HOPS', 'RATE_LIMIT_WINDOW_MS', 'RATE_LIMIT_MAX', 'UPLOAD_DIR', 'KYC_PRIVATE_DIR', 'DEPLOY_PRIVATE_DIR', 'MATERIAL_PRIVATE_DIR']);

function storageOf(key) {
  const contract = require('./q-contract').Q_CONFIG_CONTRACT;
  const c = contract.find((x) => x.key === key);
  if (c) return c.storage;
  return SECRET_ENV_KEYS.includes(key) ? 'vault' : 'env';
}

/** 扫描并登记：[{ key, file, line, mode, storage }] */
function auditRuntimeWiring() {
  const files = listRuntimeFiles();
  const srcMap = new Map();
  const entries = [];
  const re = /process\.env\.([A-Z_0-9]+)|process\.env\['([A-Z_0-9]+)'\]/g;
  for (const rel of files) {
    const abs = path.join(API, rel);
    const src = fs.readFileSync(abs, 'utf8');
    srcMap.set(rel, src);
    let m;
    while ((m = re.exec(src))) {
      const key = m[1] || m[2];
      const line = src.slice(0, m.index).split('\n').length;
      // 注释里的标记（Q06-Q12 的 compatibility markers）不算消费
      const lineText = src.split('\n')[line - 1] || '';
      const before = lineText.slice(0, lineText.indexOf('process.env.' + key));
      if ((before.split('//').length - 1) >= 1 && !lineText.includes('resolveRuntime') && !lineText.includes('readRuntime')) {
        // 整行含 // 在 process.env 之前——可能是注释标记；再细判：截取 // 后文本
        const afterSlash = lineText.slice(lineText.indexOf('//'));
        if (afterSlash.includes('process.env.' + key)) continue; // 纯注释
      }
      entries.push({ key, file: rel, line, mode: modeForKey(rel, key, srcMap), storage: storageOf(key) });
    }
  }
  // 去重（同键同文件同模式保留一条，行号取最小）
  const dedup = new Map();
  for (const e of entries) {
    const k = e.key + '@' + e.file + '@' + e.mode;
    const prev = dedup.get(k);
    if (!prev || e.line < prev.line) dedup.set(k, e);
  }
  return { entries: [...dedup.values()], files: files.length };
}

module.exports = { auditRuntimeWiring, SECRET_ENV_KEYS };
