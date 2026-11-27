#!/usr/bin/env node
// LOOP-K N36（G-07）：程序生成应用图标、后台标签图标与分享卡片图。
// 纯 Node + 既有依赖 sharp（栅格化 SVG）——不连库、不读 MX_DB_PATH、不引入第三方素材、不含文字（无字体依赖）。
// 用法：node scripts/gen-icons.js [--out <目录>]
//   缺省把产物写到仓库内的正式位置；带 --out 时写到 <目录> 下（相对路径与 base/src 下的口径一致：
//   h5/icons/*、h5/share/*、admin/favicon.svg）。同一台机器上重复运行结果逐字节相同（无时间戳、无随机数）。
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const SRC = path.resolve(__dirname, '..', '..'); // base/src
const BRAND = '#FFA933'; // --brand-primary（tokens.css:31）
const GLYPH = '#4a2c00'; // --c-on-light（tokens.css:80）：深棕图形压亮橙，对比度约 6.6:1

// 盒子图形：以 (0,0) 为中心的 <g>，半径约 130 的简洁礼盒（盖、身、竖丝带、结），512 视窗下落在
// 中央直径 80% 安全区内（最远点距中心约 161px < 204.8px），满足 manifest maskable 用途。
function boxGlyph(fill) {
  return `<g fill="${fill}">`
    + '<rect x="-100" y="-60" width="200" height="56" rx="12"/>'
    + '<rect x="-80" y="6" width="160" height="120" rx="12"/>'
    + '<rect x="-20" y="-60" width="40" height="186"/>'
    + '<circle cx="0" cy="-70" r="16"/>'
    + '</g>';
}

// 方形图标（矢量源）：橙色满幅底 + 居中盒子图形，无文字。
function iconSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">`
    + `<rect width="512" height="512" fill="${BRAND}"/>`
    + `<g transform="translate(256 246)">${boxGlyph(GLYPH)}</g>`
    + '</svg>';
}

// 分享卡片 1200×630（og:image）：橙色底，居中大盒子图形与两个浅色装饰圆，无文字、无盒子数据。
function shareSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">'
    + `<rect width="1200" height="630" fill="${BRAND}"/>`
    + '<circle cx="150" cy="80" r="220" fill="#FFFFFF" opacity="0.14"/>'
    + '<circle cx="1080" cy="570" r="260" fill="#FFFFFF" opacity="0.14"/>'
    + '<circle cx="1010" cy="110" r="90" fill="#FFFFFF" opacity="0.10"/>'
    + '<g transform="translate(600 320) scale(1.35)">' + boxGlyph(GLYPH) + '</g>'
    + '</svg>';
}

// N38：默认横幅 1280×720（16:9，与 banner_ratio 缺省一致，不裁切）。文字用 <text> 由浏览器渲染，
// 三句定死（v1.10：只陈述产品事实，无 GRATIS / JUGAR 一类活动承诺与行动号召）。
const BANNER_LINES = [
  'Cajas misteriosas con premios reales',
  'Probabilidades públicas y verificables',
  'Retiro por SPEI a tu CLABE',
];
function bannerSvg(i) {
  const line = BANNER_LINES[i];
  // 每张一个柔和的背景变体：品牌橙底 + 浅色装饰圆 + 深棕文字（对比度约 6.6:1）
  const deco = [
    '<circle cx="1120" cy="-40" r="260" fill="#FFFFFF" opacity="0.12"/><circle cx="120" cy="760" r="200" fill="#FFFFFF" opacity="0.10"/>',
    '<circle cx="80" cy="80" r="220" fill="#FFFFFF" opacity="0.12"/><circle cx="1180" cy="640" r="240" fill="#FFFFFF" opacity="0.10"/>',
    '<circle cx="600" cy="-140" r="300" fill="#FFFFFF" opacity="0.10"/>',
  ][i];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">`
    + `<rect width="1280" height="720" fill="${BRAND}"/>`
    + deco
    + `<text x="640" y="380" text-anchor="middle" fill="${GLYPH}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="58">${line}</text>`
    + '</svg>';
}

// N38：奖品封面占位图 512×512（1:1）：品牌橙浅底 + 居中盒子图形，无文字、无 emoji。
function placeholderSvg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'
    + '<rect width="512" height="512" fill="' + BRAND + '" opacity="0.18"/>'
    + '<g transform="translate(256 240) scale(1.1)">' + boxGlyph(GLYPH) + '</g>'
    + '</svg>';
}

// 产物清单：rel 是 --out 下的相对路径（与 base/src 口径一致）；repo() 映射回仓库内的真实位置。
const ARTIFACTS = [
  { rel: 'h5/icons/icon-192x192.png', svg: () => iconSvg(192), repo: 'h5/public/icons/icon-192x192.png' },
  { rel: 'h5/icons/icon-512x512.png', svg: () => iconSvg(512), repo: 'h5/public/icons/icon-512x512.png' },
  { rel: 'h5/icons/apple-touch-icon.png', svg: () => iconSvg(180), repo: 'h5/public/icons/apple-touch-icon.png' },
  { rel: 'h5/icons/favicon-32x32.png', svg: () => iconSvg(32), repo: 'h5/public/icons/favicon-32x32.png' },
  { rel: 'h5/icons/icon.svg', text: () => iconSvg(512), repo: 'h5/public/icons/icon.svg' },
  { rel: 'h5/share/box-1200x630.png', svg: () => shareSvg(), repo: 'h5/public/share/box-1200x630.png' },
  { rel: 'admin/favicon.svg', text: () => iconSvg(512), repo: 'admin/public/favicon.svg' },
  // N38：默认横幅与奖品封面占位图
  { rel: 'h5/public/assets/mx/banner/banner-1.svg', text: () => bannerSvg(0), repo: 'h5/public/assets/mx/banner/banner-1.svg' },
  { rel: 'h5/public/assets/mx/banner/banner-2.svg', text: () => bannerSvg(1), repo: 'h5/public/assets/mx/banner/banner-2.svg' },
  { rel: 'h5/public/assets/mx/banner/banner-3.svg', text: () => bannerSvg(2), repo: 'h5/public/assets/mx/banner/banner-3.svg' },
  { rel: 'h5/public/assets/mx/placeholder.svg', text: () => placeholderSvg(), repo: 'h5/public/assets/mx/placeholder.svg' },
];

async function main() {
  const argv = process.argv.slice(2);
  let outDir = null;
  const oi = argv.indexOf('--out');
  if (oi !== -1) {
    outDir = argv[oi + 1];
    if (!outDir) { console.error('gen-icons: --out 需要一个目录参数'); process.exit(2); }
  }
  for (const a of ARTIFACTS) {
    const dest = outDir ? path.join(outDir, a.rel) : path.join(SRC, a.repo);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (a.text) {
      fs.writeFileSync(dest, a.text());
    } else {
      const png = await sharp(Buffer.from(a.svg()), { density: 72 }).png({ compressionLevel: 9 }).toBuffer();
      fs.writeFileSync(dest, png);
    }
  }
  console.log(`gen-icons: ${ARTIFACTS.length} 个产物已写入 ${outDir || '仓库内正式位置'}`);
}

main().catch((e) => { console.error('gen-icons 失败:', e && e.message); process.exit(1); });
