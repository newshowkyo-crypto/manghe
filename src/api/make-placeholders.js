/**
 * 为无法访问的远端图生成本地占位图（SVG），并登记到 image_map.json
 * 目标站自身也访问不到的素材（OSS AccessDenied / 域名失效），用占位图保证 UI 不塌。
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const ROOT = 'E:/逆向/1';
const ASSETS = path.join(ROOT, 'assets');
const MAP = path.join(ASSETS, 'data/image_map.json');

const map = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP, 'utf8')) : {};
const urls = fs.existsSync(path.join(ASSETS, 'raw/urls.json'))
  ? JSON.parse(fs.readFileSync(path.join(ASSETS, 'raw/urls.json'), 'utf8')) : [];

const missing = urls.filter(u => !map[u]);
if (!missing.length) { console.log('无缺失素材'); process.exit(0); }

const GLYPH = '🎁';
const PALETTE = [
  ['#2B2D42', '#8D99AE'], ['#3D348B', '#7678ED'], ['#5A189A', '#9D4EDD'],
  ['#7B2CBF', '#C77DFF'], ['#006466', '#83C5BE'], ['#1B4332', '#74C69D'],
  ['#9D0208', '#E85D75'], ['#7F4F24', '#DDA15E'],
];

let n = 0;
for (const u of missing) {
  const sha = crypto.createHash('sha256').update(u).digest('hex');
  const sub = sha.slice(0, 2);
  const rel = path.join('images', 'placeholder', sub, sha + '.svg');
  const abs = path.join(ASSETS, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });

  if (!fs.existsSync(abs)) {
    const h = parseInt(sha.slice(2, 8), 16);
    const [c1, c2] = PALETTE[h % PALETTE.length];
    const label = decodeURIComponent(u.split('/').pop() || '').slice(0, 12);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>
  </linearGradient></defs>
  <rect width="400" height="400" fill="url(#g)"/>
  <text x="200" y="210" font-size="120" text-anchor="middle" fill="rgba(255,255,255,.85)">${GLYPH}</text>
  <text x="200" y="290" font-size="20" text-anchor="middle" fill="rgba(255,255,255,.55)">${label}</text>
</svg>`;
    fs.writeFileSync(abs, svg, 'utf8');
  }
  map[u] = rel.replace(/\\/g, '/');
  n++;
}

fs.writeFileSync(MAP, JSON.stringify(map, null, 2), 'utf8');
console.log(`已生成占位图 ${n} 张 → assets/images/placeholder/`);
console.log(`映射总数 ${Object.keys(map).length}`);
