/**
 * 查找空键
 */

const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../h5/src/locales');

const locales = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'es-419'];

for (const loc of locales) {
  const file = path.join(LOCALES_DIR, `${loc}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  
  function findEmpty(obj, prefix = '') {
    const empties = [];
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'object' && v !== null) {
        empties.push(...findEmpty(v, key));
      } else if (!v || v === '') {
        empties.push(key);
      }
    }
    return empties;
  }
  
  const empties = findEmpty(data);
  console.log(`${loc}: ${empties.length} 空键`);
  for (const key of empties) {
    console.log(`  - ${key}`);
  }
}
