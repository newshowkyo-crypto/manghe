/**
 * sync-nav-keys.js — V09（LOOP-V）：把 es-MX 的 nav 新键同步到其余 12 包。
 * 同步策略与 U21 fill 一致：缺失键回填基准文案（回退链兜底语义不变，运营后续按包补翻译）。
 * 幂等：只补缺失，不覆盖已有值。结束后复跑 locale-parity 断言全包不缺键。
 *
 *   node scripts/loop-v/sync-nav-keys.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.resolve(__dirname, '../../../h5/src/locales');
const BASE = 'es-MX';

function main() {
  const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', ''));
  const base = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, BASE + '.json'), 'utf8'));
  const baseNav = base.nav || {};
  const stats = {};
  for (const name of files) {
    if (name === BASE) continue;
    const p = path.join(LOCALES_DIR, name + '.json');
    const pack = JSON.parse(fs.readFileSync(p, 'utf8'));
    pack.nav = pack.nav || {};
    let filled = 0;
    for (const [k, v] of Object.entries(baseNav)) {
      if (!(k in pack.nav)) { pack.nav[k] = v; filled++; }
    }
    fs.writeFileSync(p, JSON.stringify(pack, null, 2) + '\n', 'utf8');
    stats[name] = filled;
  }
  console.log('[sync-nav-keys] filled:', JSON.stringify(stats));
}

main();
