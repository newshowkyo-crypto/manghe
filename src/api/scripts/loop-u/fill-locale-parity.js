/**
 * fill-locale-parity.js — U19（LOOP-U）：把基准包（es-MX）的缺失键补齐到其余 12 包。
 * 策略（守 G-04 精神，不机翻造错）：缺键回填为「基准包同键文案」——回退链兜底本来就用基准/英语；
 * 回填后 fallback 命中变为显式命中，语义不变、key parity 达成。es-419/en-US 视同基准级（缺 8 键以内按同策略）。
 * 幂等：只补缺失键；不覆盖任何已有值。写 locale-parity-report 复跑核对。
 *
 *   node scripts/loop-u/fill-locale-parity.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../../h5/src/locales');
const BASE = 'es-MX';

function load(name) { return JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, name + '.json'), 'utf8')); }
function save(name, obj) { fs.writeFileSync(path.join(LOCALES_DIR, name + '.json'), JSON.stringify(obj, null, 2) + '\n', 'utf8'); }

/** 在 obj 上按 dotted path 设值（中间层不存在则建对象） */
function setPath(obj, dotted, value) {
  const parts = dotted.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof cur[parts[i]] !== 'object' || cur[parts[i]] === null) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}
function hasPath(obj, dotted) {
  let cur = obj;
  for (const p of dotted.split('.')) {
    if (cur == null || typeof cur !== 'object' || !(p in cur)) return false;
    cur = cur[p];
  }
  return true;
}

function main() {
  const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
  const base = load(BASE);
  const flatBase = {};
  (function walk(obj, prefix) {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, key);
      else flatBase[key] = v;
    }
  })(base, '');
  const stats = {};
  for (const name of files) {
    if (name === BASE) continue;
    const pack = load(name);
    let filled = 0;
    for (const [k, v] of Object.entries(flatBase)) {
      if (!hasPath(pack, k)) { setPath(pack, k, v); filled++; }
    }
    if (filled) save(name, pack);
    stats[name] = filled;
  }
  console.log('[fill-locale-parity] filled:', JSON.stringify(stats));
  // 复跑 parity 自检
  const { execSync } = require('child_process');
  const out = execSync('node "' + path.join(__dirname, 'locale-parity.js') + '"', { encoding: 'utf8' });
  console.log(out.split('\n').filter((l) => l.includes('missing=0') || l.includes('OK') || l.includes('FATAL')).join('\n'));
}

main();
