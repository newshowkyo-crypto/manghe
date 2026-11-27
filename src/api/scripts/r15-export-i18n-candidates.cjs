#!/usr/bin/env node
/**
 * 导出 pt-BR/ko-KR/ar-AE 英文同文候选清单
 */


// R15-P0-04: 动态解析活跃 run，禁止硬编码旧 run/端口
const __r15run = (() => {
  const fs = require('fs'), path = require('path');
  const p = path.resolve(__dirname, '../../../docs/catpaw-r15-package/CURRENT_RUN.json');
  if (!fs.existsSync(p)) return { run_id: 'adhoc', ports: {} }; // CURRENT_RUN.json 已不在仓库
  const c = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (c.status === 'FRESH_RUN_REQUIRED') throw new Error('FRESH_RUN_REQUIRED: 需先 prepare_run.py');
  return c;
})();

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../h5/src/locales');
const RUN_ID = __r15run.run_id;
const EVIDENCE_DIR = path.resolve(__dirname, '../../../docs/evidence', RUN_ID);

function loadLocale(locale) {
  const filePath = path.join(LOCALES_DIR, `${locale}.json`);
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content);
}

function getAllKeys(obj, prefix = '') {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      keys.push(...getAllKeys(value, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

function getValue(obj, keyPath) {
  const parts = keyPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

function isEnglishCandidate(value) {
  if (typeof value !== 'string') return false;
  if (value.length <= 12) return false;
  return /^[a-zA-Z0-9\s\p{P}]+$/u.test(value);
}

const enData = loadLocale('en-US');
const targetLocales = ['pt-BR', 'ko-KR', 'ar-AE'];

const output = {
  generated_at: new Date().toISOString(),
  run_id: RUN_ID,
  locales: {}
};

for (const locale of targetLocales) {
  const localeData = loadLocale(locale);
  const keys = getAllKeys(localeData);
  const candidates = [];
  
  for (const key of keys) {
    const localeValue = getValue(localeData, key);
    const enValue = getValue(enData, key);
    
    if (typeof localeValue === 'string' && typeof enValue === 'string') {
      if (localeValue === enValue && isEnglishCandidate(localeValue)) {
        candidates.push({
          key,
          value: localeValue,
          length: localeValue.length
        });
      }
    }
  }
  
  output.locales[locale] = {
    total_candidates: candidates.length,
    candidates: candidates.sort((a, b) => a.key.localeCompare(b.key))
  };
  
  console.log(`${locale}: ${candidates.length} 个英文同文候选`);
}

const outputPath = path.join(EVIDENCE_DIR, 'r15-p1-05-i18n-candidates.json');
fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
console.log(`\n导出: ${outputPath}`);
