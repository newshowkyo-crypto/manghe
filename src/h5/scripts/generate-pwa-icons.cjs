#!/usr/bin/env node
/**
 * PWA 图标生成脚本
 * 生成 192x192 和 512x512 的 PWA 图标
 * 使用 SVG 转 PNG（需要 sharp）
 */

const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.resolve(__dirname, '../public');
const ICONS_DIR = path.join(PUBLIC_DIR, 'icons');

// 确保图标目录存在
if (!fs.existsSync(ICONS_DIR)) {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
}

// 生成图标 SVG（带圆角背景）
function generateIconSVG(size) {
  const fontSize = size * 0.4;
  return `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#FFA933"/>
      <stop offset="100%" style="stop-color:#FF7A45"/>
    </linearGradient>
    <linearGradient id="text" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:#FFFFFF"/>
      <stop offset="100%" style="stop-color:#FFF5E6"/>
    </linearGradient>
  </defs>
  
  <!-- 圆角背景 -->
  <rect width="${size}" height="${size}" rx="${size * 0.2}" fill="url(#bg)"/>
  
  <!-- 装饰圆 -->
  <circle cx="${size * 0.75}" cy="${size * 0.25}" r="${size * 0.15}" fill="rgba(255,255,255,0.2)"/>
  <circle cx="${size * 0.25}" cy="${size * 0.75}" r="${size * 0.1}" fill="rgba(255,255,255,0.15)"/>
  
  <!-- V6MAX 文字 -->
  <text x="50%" y="50%" 
        font-family="Arial, sans-serif" 
        font-size="${fontSize}" 
        font-weight="bold" 
        fill="url(#text)" 
        text-anchor="middle" 
        dominant-baseline="central">
    V6
  </text>
  
  <!-- 底部装饰线 -->
  <rect x="${size * 0.3}" y="${size * 0.68}" 
        width="${size * 0.4}" height="${size * 0.02}" 
        rx="${size * 0.01}" fill="rgba(255,255,255,0.5)"/>
</svg>
`.trim();
}

// 保存 SVG 文件
function saveSVG(filename, svg) {
  const filepath = path.join(ICONS_DIR, filename);
  fs.writeFileSync(filepath, svg, 'utf-8');
  console.log(`✅ 已生成: ${filepath}`);
}

// 生成图标
console.log('开始生成 PWA 图标...\n');

// 192x192 图标
const icon192 = generateIconSVG(192);
saveSVG('icon-192x192.svg', icon192);

// 512x512 图标
const icon512 = generateIconSVG(512);
saveSVG('icon-512x512.svg', icon512);

// 生成 Apple Touch Icon (180x180)
const appleIcon = generateIconSVG(180);
saveSVG('apple-touch-icon.svg', appleIcon);

// 生成 favicon (32x32)
const favicon = generateIconSVG(32);
saveSVG('favicon-32x32.svg', favicon);

console.log('\n✅ PWA 图标生成完成');
console.log('\n注意：');
console.log('1. SVG 图标已生成到 public/icons/ 目录');
console.log('2. 如需 PNG 格式，请使用以下命令转换：');
console.log('   npm install sharp');
console.log('   然后运行: node scripts/convert-svg-to-png.cjs');
console.log('\n3. 或者使用在线工具将 SVG 转换为 PNG');
console.log('   推荐尺寸: 192x192, 512x512, 180x180');
