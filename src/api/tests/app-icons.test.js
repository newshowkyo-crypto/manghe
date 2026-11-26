// LOOP-K N36（G-07）：应用图标 —— 引用对应真实文件与尺寸、旧素材不再存在、全站扫描无旧品牌字形。
// 双向自测（G-83）：夹具里故意写错的样例必须报出，合法样例必须不报。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const BASE = path.resolve(__dirname, '..', '..', '..'); // base/
const H5ROOT = path.join(BASE, 'src', 'h5');
const H5SRC = path.join(H5ROOT, 'src');
const ADM = path.join(BASE, 'src', 'admin');
const API = path.resolve(__dirname, '..');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const exists = (rel) => fs.existsSync(path.join(H5ROOT, 'public', rel));

// ───────── PNG IHDR：宽高在文件偏移 16–23（4 字节大端 × 2）─────────
function pngSize(buf) {
  assert.strictEqual(buf.toString('latin1', 0, 8), '\x89PNG\r\n\x1a\n', '不是 PNG 签名');
  assert.strictEqual(buf.toString('latin1', 12, 16), 'IHDR', '第一个块不是 IHDR');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// ───────── 产物来自脚本：--out 到临时目录逐字节对照（N38 会往 gen-icons.js 追加输出，这里只对照 N36 的 7 项）─────────
const { execFileSync } = require('child_process');
const os = require('os');
test('N36 (b) 产物来自脚本：--out 生成与仓库内 7 个产物逐字节相同', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n36-icons-'));
  try {
    execFileSync(process.execPath, [path.join(API, 'scripts', 'gen-icons.js'), '--out', out], { stdio: 'pipe' });
    const pairs = [
      ['h5/icons/icon-192x192.png', 'h5/public/icons/icon-192x192.png'],
      ['h5/icons/icon-512x512.png', 'h5/public/icons/icon-512x512.png'],
      ['h5/icons/apple-touch-icon.png', 'h5/public/icons/apple-touch-icon.png'],
      ['h5/icons/favicon-32x32.png', 'h5/public/icons/favicon-32x32.png'],
      ['h5/icons/icon.svg', 'h5/public/icons/icon.svg'],
      ['h5/share/box-1200x630.png', 'h5/public/share/box-1200x630.png'],
      ['admin/favicon.svg', 'admin/public/favicon.svg'],
    ];
    for (const [rel, repo] of pairs) {
      const a = fs.readFileSync(path.join(out, rel));
      const b = fs.readFileSync(path.join(BASE, 'src', repo));
      assert.ok(a.equals(b), `产物与仓库内不一致：${rel}`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

// ───────── (a) 引用对应文件 ─────────
test('N36 (a) manifest 引用的每个图标与启动图路径都对应存在的文件且尺寸正确', () => {
  const src = read(path.join(H5ROOT, 'vite.config.js'));
  const at = src.indexOf('manifest:');
  assert.ok(at > 0, 'vite.config.js 里没有 manifest:');
  const iconsSrc = src.slice(src.indexOf('icons:', at));
  const refs = [...iconsSrc.matchAll(/src:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepStrictEqual(refs.sort(), ['/icons/icon-192x192.png', '/icons/icon-512x512.png'], 'manifest 图标清单已变，需同步本断言');
  const sizes = { '/icons/icon-192x192.png': [192, 192], '/icons/icon-512x512.png': [512, 512] };
  for (const ref of refs) {
    const rel = ref.replace(/^\//, '');
    assert.ok(exists(rel), `manifest 引用的文件不存在：${ref}`);
    const { width, height } = pngSize(fs.readFileSync(path.join(H5ROOT, 'public', rel)));
    const [w, h] = sizes[ref];
    assert.strictEqual(`${width}x${height}`, `${w}x${h}`, `${ref} 尺寸 ${width}x${height} ≠ 标称 ${w}x${h}`);
  }
});

test('N36 (a) index.html 的图标引用对应存在的文件；apple-touch-icon 180、favicon 32、分享图 1200x630', () => {
  const html = read(path.join(H5ROOT, 'index.html'));
  const hrefs = [...html.matchAll(/href="(\/icons\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 3, 'index.html 的 /icons/ 引用不应少于 3 处');
  const dims = { '/icons/favicon-32x32.png': [32, 32], '/icons/apple-touch-icon.png': [180, 180] };
  for (const href of [...new Set(hrefs)]) {
    const rel = href.replace(/^\//, '');
    assert.ok(exists(rel), `index.html 引用的图标不存在：${href}`);
    if (dims[href]) {
      const { width, height } = pngSize(fs.readFileSync(path.join(H5ROOT, 'public', rel)));
      const [w, h] = dims[href];
      assert.strictEqual(`${width}x${height}`, `${w}x${h}`, `${href} 尺寸不符`);
    }
  }
  assert.ok(html.includes('href="/icons/icon.svg"'), 'mask-icon 应指向 /icons/icon.svg（Safari 只认 SVG）');
  const share = fs.readFileSync(path.join(H5ROOT, 'public', 'share', 'box-1200x630.png'));
  const { width, height } = pngSize(share);
  assert.strictEqual(`${width}x${height}`, '1200x630', '分享图应为 1200x630');
});

test('N36 (a) includeAssets 每一项都对应真实文件（favicon.svg 已移除）', () => {
  const src = read(path.join(H5ROOT, 'vite.config.js'));
  const m = /includeAssets:\s*\[([^\]]*)\]/.exec(src);
  assert.ok(m, '未找到 includeAssets');
  const items = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  assert.ok(!items.includes('favicon.svg'), 'includeAssets 仍含不存在的 favicon.svg');
  for (const item of items) {
    const dir = path.join(H5ROOT, 'public', path.dirname(item));
    const pattern = new RegExp('^' + path.basename(item).replace(/[.*+?${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '[^/\\\\]*') + '$');
    const hits = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => pattern.test(f));
    assert.ok(hits, `includeAssets 项 ${item} 在 public/ 下没有任何对应文件`);
  }
});

// ───────── (b) 旧素材不再存在 ─────────
const GONE = [
  // 4 个旧品牌 SVG（icons/）
  'icons/icon-512x512.svg', 'icons/icon-192x192.svg', 'icons/apple-touch-icon.svg', 'icons/favicon-32x32.svg',
  // 4 个含 V6 字形的占位 SVG（public/assets/images/ 及其嵌套副本）
  'assets/images/a3/bc0b58d4e4a819da4dd781e2872cf9af47606a77cf0c7a0501e3e037f2ed30.svg',
  'assets/images/e0/edbf663aa0974266d7a54e883ecca1393e515ece5ac84e802291fd0bf2d1e2.svg',
  'assets/images/assets/images/a3/bc0b58d4e4a819da4dd781e2872cf9af47606a77cf0c7a0501e3e037f2ed30.svg',
  'assets/images/assets/images/e0/edbf663aa0974266d7a54e883ecca1393e515ece5ac84e802291fd0bf2d1e2.svg',
  // 9 张带中文的上游游戏入口图（会经 workbox 预缓存进入构建产物）
  'static/images/djk.png', 'static/images/ddp.png', 'static/images/flc.png', 'static/images/klhb.png',
  'static/images/lzs.png', 'static/images/phb.png', 'static/images/ttlq.png', 'static/images/wjt.png', 'static/images/yzxd.png',
];
test('N36 (b) 旧品牌 SVG、V6 字形占位 SVG 与 9 张中文入口图已不存在', () => {
  const still = GONE.filter((rel) => fs.existsSync(path.join(H5ROOT, 'public', rel)));
  assert.deepStrictEqual(still, [], `旧素材仍存在：${still.join(', ')}`);
});

// ───────── (c) 扫描：无 V6MAX / V6 字形（导出供自测调用，G-83）─────────
const stripHtmlComments = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
/** 扫描 public 下的文本素材：.svg/.html/.json/.txt 不得含 V6MAX；SVG 的 <text> 内容不得含 V6 */
function scanPublicAssets(root) {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!/\.(svg|html|json|txt)$/i.test(e.name)) continue;
      // SVG 的 XML 注释不算命中（合法样例：注释里提到旧品牌名）；其余文件全文检测
      const raw = read(abs);
      const text = /\.svg$/i.test(e.name) ? raw.replace(/<!--[\s\S]*?-->/g, '') : raw;
      if (/v6max/i.test(text)) hits.push({ file: abs, kind: 'v6max-text', detail: 'V6MAX 出现在文件内容' });
      for (const m of text.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)) {
        if (/v6/i.test(m[1])) hits.push({ file: abs, kind: 'v6-glyph', detail: `<text> 含 V6 字形：${m[1].trim()}` });
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
  return hits;
}
/** 扫描 H5/src 的 .vue 模板段（去 HTML 注释）与语言包值：不得含 v6max */
function scanH5Source(srcDir, packFiles) {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!/\.vue$/i.test(e.name)) continue;
      const src = read(abs);
      const tpl = stripHtmlComments(src).match(/<template>[\s\S]*<\/template>/i);
      if (tpl && /v6max/i.test(tpl[0])) hits.push({ file: abs, kind: 'template', detail: '模板段含 v6max 外链或字样' });
    }
  };
  walk(srcDir);
  for (const f of packFiles) {
    const pack = JSON.parse(read(f));
    const check = (obj, prefix) => {
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') { if (/v6max/i.test(v)) hits.push({ file: f, kind: 'locale', detail: `${prefix}${k} = ${v}` }); }
        else if (v && typeof v === 'object') check(v, prefix + k + '.');
      }
    };
    check(pack, '');
  }
  return hits;
}
/** 扫描后台三个点名文件：不得含 V6MAX */
function scanAdmin(files) {
  return files
    .filter((f) => /v6max/i.test(read(f)))
    .map((f) => ({ file: f, kind: 'admin', detail: 'V6MAX 出现在文件内容' }));
}
module.exports = { scanPublicAssets, scanH5Source, scanAdmin };

test('N36 (c) 扫描：public 素材、H5 模板与语言包值、后台三点名文件无 V6MAX / V6 字形', () => {
  const pubHits = scanPublicAssets(path.join(H5ROOT, 'public'));
  assert.deepStrictEqual(pubHits, [], `public 素材命中：${JSON.stringify(pubHits)}`);
  const srcHits = scanH5Source(H5SRC, ['es-MX', 'es-419', 'en-US'].map((n) => path.join(H5SRC, 'locales', n + '.json')));
  assert.deepStrictEqual(srcHits, [], `H5 源码命中：${JSON.stringify(srcHits)}`);
  const admHits = scanAdmin([path.join(ADM, 'public', 'favicon.svg'), path.join(ADM, 'src', 'layouts', 'MainLayout.vue'), path.join(ADM, 'src', 'views', 'Login.vue')]);
  assert.deepStrictEqual(admHits, [], `后台命中：${JSON.stringify(admHits)}`);
});

// ───────── 自测夹具（G-83 双向）：故意的错误样例必须报出、合法样例必须不报 ─────────
test('N36 (c) 自测：夹具应报的样例全部报出', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n36-scan-'));
  try {
    fs.writeFileSync(path.join(tmp, 'bad.svg'), '<svg><text>V6MAX 文字</text></svg>');
    fs.writeFileSync(path.join(tmp, 'bad2.svg'), '<svg><text>V6</text></svg>');
    fs.writeFileSync(path.join(tmp, 'note.svg'), '<svg><!-- 注释提到 V6MAX 但内容没有 --></svg>');
    fs.writeFileSync(path.join(tmp, 'clean.svg'), '<svg><text>Caja MX</text></svg>');
    const hits = scanPublicAssets(tmp);
    const files = hits.map((h) => path.basename(h.file));
    assert.ok(files.includes('bad.svg'), '含 V6MAX 的 SVG 未报出');
    assert.ok(files.includes('bad2.svg'), '<text> 含 V6 的 SVG 未报出');
    assert.ok(!files.includes('note.svg'), '注释提到 V6MAX 的 SVG 不应报');
    assert.ok(!files.includes('clean.svg'), '合法 SVG 不应报');

    const srcTmp = path.join(tmp, 'comp');
    fs.mkdirSync(srcTmp);
    fs.writeFileSync(path.join(srcTmp, 'A.vue'), '<template>\n  <img src="https://x/v6max/a.png" />\n</template>');
    fs.writeFileSync(path.join(srcTmp, 'B.vue'), '<template>\n  <!-- 注释里出现 V6MAX 无妨 -->\n  <img src="/icons/icon.svg" />\n</template>');
    const packTmp = path.join(tmp, 'pack.json');
    fs.writeFileSync(packTmp, JSON.stringify({ app: { name: 'V6max Loot Box', v6key: 'Caja MX' } }));
    const srcHits = scanH5Source(srcTmp, [packTmp]);
    const srcFiles = srcHits.map((h) => path.basename(h.file)).sort();
    assert.deepStrictEqual(srcFiles, ['A.vue', 'pack.json'], `模板外链与语言包值应报、注释不应报：${JSON.stringify(srcHits)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
