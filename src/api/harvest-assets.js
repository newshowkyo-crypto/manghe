/**
 * 素材采集器 v2 —— 基于源站 API 全量奖品清单
 *
 * 特点：
 *  - 权威数据源：assets/data/source_goods.json（500 奖品 + 63 等级 + 230 图片 URL）
 *  - 多桶回退：dbchj(403) → 尝试 huixinyunmh/mhsc88/aldmh 同名文件
 *  - 失败兜底：生成带主题色的 SVG 占位图（写入 public/assets/images/）
 *  - 输出：assets/data/image_map.json（远程 URL → 本地相对路径）
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const ROOT = 'E:/逆向/1';
const DATA = path.join(ROOT, 'assets/data');
const SRC = JSON.parse(fs.readFileSync(path.join(DATA, 'source_goods.json'), 'utf8'));
const MAP_FILE = path.join(DATA, 'image_map.json');

const map = fs.existsSync(MAP_FILE) ? JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')) : {};

// 候选桶顺序（dbchj 最先，失败则回退）
const HOST_FALLBACK = [
  'dbchj.oss-cn-beijing.aliyuncs.com',
  'huixinyunmh.oss-cn-beijing.aliyuncs.com',
  'mhsc88.oss-cn-beijing.aliyuncs.com',
  'aldmh.oss-cn-beijing.aliyuncs.com',
];

const OUT_DIRS = [
  path.join(ROOT, 'src/h5/public/assets/images'),
  path.join(ROOT, 'src/admin/public/assets/images'),
  path.join(ROOT, 'assets/images'),
];
for (const d of OUT_DIRS) fs.mkdirSync(d, { recursive: true });

const hash = (u) => crypto.createHash('sha256').update(u).digest('hex');
const rel = (u) => {
  const h = hash(u);
  return `assets/images/${h.slice(0, 2)}/${h.slice(2)}.webp`;
};

async function tryDownload(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch(url, { signal: c.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    if (!/image\//.test(ct)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 500) return null;
    return buf;
  } catch { clearTimeout(t); return null; }
}

/** 生成主题 SVG 占位（蓝色盲盒主题） */
function makePlaceholder(label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#FFA933"/><stop offset="1" stop-color="#874CFF"/></linearGradient></defs>
<rect width="400" height="400" fill="url(#g)"/>
<circle cx="200" cy="200" r="96" fill="rgba(255,255,255,.22)"/>
<text x="200" y="196" font-family="Microsoft YaHei,sans-serif" font-size="112" font-weight="700"
 fill="#fff" text-anchor="middle">V6</text>
<text x="200" y="238" font-family="Microsoft YaHei,sans-serif" font-size="26"
 fill="rgba(255,255,255,.92)" text-anchor="middle">${label}</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

const urls = [...new Set(SRC.imageUrls)];
console.log(`待处理图片: ${urls.length}`);

const R = { ok: 0, fallback: 0, placeholder: 0, skip: 0 };
const failed = [];

const pool = 8;
let idx = 0;
async function worker() {
  while (idx < urls.length) {
    const u = urls[idx++];
    const target = rel(u);
    const abs = path.join(ROOT, 'src/h5/public', target);

    if (map[u] && fs.existsSync(abs)) { R.skip++; continue; }

    let buf = await tryDownload(u);
    if (buf) { R.ok++; }
    else {
      // 回退：换桶试同一路径
      const p = new URL(u).pathname;
      let got = null;
      for (const h of HOST_FALLBACK) {
        if (h === new URL(u).host) continue;
        got = await tryDownload(`https://${h}${p}`);
        if (got) { R.fallback++; console.log(`  ↪ 回退成功 ${h} ${p.slice(-30)}`); break; }
      }
      buf = got;
      if (!buf) {
        const label = (new URL(u).pathname.split('/').pop() || 'IMG').slice(0, 10);
        buf = makePlaceholder(label);
        R.placeholder++;
        failed.push(u);
      }
    }

    const ext = buf[0] === 0x3c ? 'svg' : 'webp';
    const outRel = ext === 'svg' ? target.replace(/\.webp$/, '.svg') : target;
    const outAbs = path.join(ROOT, 'src/h5/public', outRel);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.writeFileSync(outAbs, buf);
    map[u] = outRel;

    // 同步到其它目录
    for (const d of OUT_DIRS) {
      const t2 = path.join(d, path.basename(path.dirname(outRel)) === 'images' ? outRel.split('assets/')[1] : outRel);
      try {
        fs.mkdirSync(path.dirname(t2), { recursive: true });
        if (!fs.existsSync(t2)) fs.copyFileSync(outAbs, t2);
      } catch { }
    }

    if ((R.ok + R.fallback + R.placeholder) % 25 === 0) {
      console.log(`  ... ${R.ok + R.fallback + R.placeholder}/${urls.length}`);
    }
  }
}
await Promise.all(Array.from({ length: pool }, worker));

fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 1));

console.log(`\n=== done ===`);
console.log(`直下成功 : ${R.ok}`);
console.log(`回退成功 : ${R.fallback}`);
console.log(`占位生成 : ${R.placeholder}`);
console.log(`已存在   : ${R.skip}`);
console.log(`map 条目 : ${Object.keys(map).length} -> ${MAP_FILE}`);
if (failed.length) {
  console.log(`\n未能获取(已用占位) ${failed.length} 个:`);
  failed.forEach(f => console.log('   ' + f));
}
