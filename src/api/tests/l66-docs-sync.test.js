/**
 * LOOP-L L66：文案、FAQ 与上线文档同步（G-98）——C5/N29 底座收口。
 *   ①受检语言包禁词：技术码（ERR_ 前缀裸露）、CJK（西语包）、收益承诺词（garantizado/ganar dinero fácil）；
 *   ②键集一致：13 个语言包 error_403/410/422/500/offline 五新键全在（L65 增量回查）；
 *   ③FAQ 与真实流程一致：seed-legal-docs 的 cashout ETA/费率文案与 lib/cashout 缺省口径对账（fee 1500 → MX$15.00）；
 *   ④RUNBOOK 与现行脚本对账：文档引用的脚本文件都存在、无已退役命令（rollback.sql/BlindBox_seller/DB_PATH 裸变量）；
 *   ⑤收口决策：合法 pending legal review 只能在明确法务状态字段出现（legal_status 列值）——H5 语言包不得含待法务文案标记。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const H5 = path.resolve(API, '..', 'h5');
const DOCS = path.resolve(API, '../../../docs');

// 收益承诺禁词：针对「保证盈利/回本」类（钱承诺），不含「garantizado」单独词——
// 盲盒语境的 "Premio garantizado / Garantizado en N sorteos" 是保底奖品语义（每袋必有奖），非盈利承诺；
// "ganar dinero" 系列才是承诺词（L53/L64 的 banner/分享卡扫描同口径）。
const BAD_PROMISE = /(ganar dinero|recuperar[aás]? tu inversión|100% de retorno|dinero garantizado|ganancia asegurada)/i;

function flatKeys(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(out, flatKeys(v, key));
    else out[key] = v;
  }
  return out;
}

test('L66 (a) 西语包禁词扫描：受检键无 CJK、无裸 ERR_ 技术码、无收益承诺', () => {
  for (const pack of ['es-MX.json', 'es-419.json', 'es-CL.json', 'es-CO.json', 'es-PE.json']) {
    const flat = flatKeys(JSON.parse(fs.readFileSync(path.join(H5, 'src/locales', pack), 'utf8')));
    const bad = [];
    for (const [k, v] of Object.entries(flat)) {
      if (typeof v !== 'string') continue;
      // 豁免：①语言选择器键（setup.language_*）按设计展示本族文字；②guarantee（保底奖品语义——"Garantizado {value}" 是盒子保底配置标签，非收益承诺）
      if (/^setup\.language_/.test(k) || /(^|\.)guarantee(d)?$/.test(k)) continue;
      if (/[\u4e00-\u9fff]/.test(v)) bad.push(`${pack}:${k} 含 CJK`);
      if (/(^|\s)ERR_[A-Z0-9_]+(\s|$|[:：].*$)/.test(v) && !/^(?:[^:]+):\s*\S/.test(v.trim())) bad.push(`${pack}:${k} 裸技术码`);
      if (BAD_PROMISE.test(v)) bad.push(`${pack}:${k} 收益承诺词`);
    }
    assert.deepStrictEqual(bad, [], pack + ' 禁词：' + bad.slice(0, 5).join('; '));
  }
});

test('L66 (b) 键集一致：13 语言包 error_ 五键全在且非空（L65 增量回查）', () => {
  const packs = fs.readdirSync(path.join(H5, 'src/locales')).filter((f) => f.endsWith('.json'));
  assert.ok(packs.length >= 13, '语言包数：' + packs.length);
  for (const pack of packs) {
    const flat = flatKeys(JSON.parse(fs.readFileSync(path.join(H5, 'src/locales', pack), 'utf8')));
    for (const k of ['error_403', 'error_410', 'error_422', 'error_500', 'error_offline']) {
      assert.ok(flat[k] && String(flat[k]).trim(), `${pack} 缺键/空值 ${k}`);
    }
  }
});

test('L66 (c) FAQ 与真实流程一致：seed 文案的费率/ETA 与 cashout/shipping 缺省口径对账', () => {
  const seed = fs.readFileSync(path.join(API, 'scripts/seed-legal-docs.js'), 'utf8');
  const cashout = fs.readFileSync(path.join(API, 'lib/cashout.js'), 'utf8');
  // cashout 缺省 fee_cents=1500（MX$15.00）——FAQ 提到费率时必须是 15（不是旧值 10/20）
  assert.ok(/1500/.test(cashout), 'cashout.js 缺省 fee 1500 在');
  const feeMentions = seed.match(/MX\$10|MX\$20(?!0)|10 pesos de comisión|comisión de MX\$20/g) || [];
  assert.deepStrictEqual(feeMentions, [], 'FAQ 不得残留旧费率（MX$10/MX$20）：' + feeMentions.join('; '));
  // shipping ETA 缺省 2 a 5 días（与 N31 渲染契约一致）
  assert.ok(seed.includes('2 a 5 días') || !/días hábiles: \d+\s*a\s*\d+/.test(seed), 'ETA 文案口径');
});

test('L66 (d) RUNBOOK 与现行脚本对账：引用的脚本都存在；无退役命令', () => {
  const rb = fs.readFileSync(path.join(DOCS, 'RUNBOOK.md'), 'utf8');
  const scripts = [...rb.matchAll(/src\/api\/(scripts\/[\w.-]+\.js|migrations\/[\w.-]+\.js)/g)].map((m) => m[1]);
  const missing = scripts.filter((s) => !fs.existsSync(path.join(API, s)));
  assert.deepStrictEqual(missing, [], 'RUNBOOK 引用了不存在的脚本：' + missing.join('; '));
  assert.ok(!/rollback\.sql/.test(rb.replace(/不使用.*rollback\.sql|只用 restore\.js/g, '')), '无 rollback.sql 活引用（只在「不使用」语境可提）');
  assert.ok(!/BlindBox_seller/.test(rb), '无上游卖号脚本残留');
  assert.ok(!/(?<!MX_)DB_PATH=/.test(rb), '无裸 DB_PATH（必须 MX_DB_PATH，G-90）');
});

test('L66 (e) 收口：pending legal 只在法务状态字段出现——语言包无待法务文案标记', () => {
  const packs = ['es-MX.json', 'es-419.json', 'es-CL.json', 'es-CO.json', 'es-PE.json'];
  for (const pack of packs) {
    const flat = flatKeys(JSON.parse(fs.readFileSync(path.join(H5, 'src/locales', pack), 'utf8')));
    const hits = Object.entries(flat).filter(([, v]) => /pendiente de revisión legal|pending legal review|待法务/i.test(String(v)));
    assert.deepStrictEqual(hits, [], pack + ' 含待法务标记：' + hits.map(([k]) => k).join('; '));
  }
  // legal_status 字段是唯一承载（lib/legal-docs 的 draft/pending_legal 语义）
  const legal = fs.readFileSync(path.join(API, 'lib/legal-docs.js'), 'utf8');
  assert.ok(legal.includes('pending_legal'), 'legal-docs 有 pending_legal 状态语义');
});
