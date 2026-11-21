#!/usr/bin/env node
// R18 P1-02: 九语 locale 键完整性验证
const fs = require('node:fs');
const path = require('node:path');

const H5_LOCALES = path.resolve(__dirname, '../src/h5/src/locales');
const ADMIN_LOCALES = path.resolve(__dirname, '../src/admin/src/locales');

const files = fs.readdirSync(H5_LOCALES).filter(f => f.endsWith('.json'));
console.log(`H5 locale files: ${files.length}`);

const locales = {};
for (const file of files) {
  const data = JSON.parse(fs.readFileSync(path.join(H5_LOCALES, file), 'utf8'));
  locales[file.replace('.json', '')] = data;
}

// 以 zh-CN 为基准
const base = locales['zh-CN'];
const baseKeys = Object.keys(base).sort();
console.log(`zh-CN keys: ${baseKeys.length}`);

// 逐语言对比
const report = { base: 'zh-CN', baseKeyCount: baseKeys.length, locales: {} };
for (const [locale, data] of Object.entries(locales)) {
  if (locale === 'zh-CN') continue;
  const keys = Object.keys(data).sort();
  const missing = baseKeys.filter(k => !keys.includes(k));
  const extra = keys.filter(k => !baseKeys.includes(k));
  report.locales[locale] = { keyCount: keys.length, missingCount: missing.length, extraCount: extra.length, missing: missing.slice(0, 10) };
  console.log(`${locale}: ${keys.length} keys, ${missing.length} missing, ${extra.length} extra`);
  if (missing.length > 0) console.log(`  Missing sample: ${missing.slice(0, 5).join(', ')}`);
}

// 检查值是否与 zh-CN 相同（未翻译）
let untranslated = 0;
for (const [locale, data] of Object.entries(locales)) {
  if (locale === 'zh-CN') continue;
  for (const key of baseKeys) {
    if (data[key] === base[key] && typeof base[key] === 'string' && base[key].length > 2) {
      untranslated++;
    }
  }
}
report.untranslatedCount = untranslated;
console.log(`\nUntranslated (same as zh-CN): ${untranslated}`);

const resultFile = path.resolve(__dirname, '../docs/evidence/catpaw-r18-20261110T150000Z-7c31a9/locale-9lang-report.json');
fs.writeFileSync(resultFile, JSON.stringify(report, null, 2));
console.log(`\nEvidence: ${resultFile}`);
