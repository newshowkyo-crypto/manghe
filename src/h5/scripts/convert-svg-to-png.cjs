#!/usr/bin/env node
/**
 * SVG 转 PNG 转换脚本
 * 需要安装 sharp: npm install sharp --save-dev
 */

const fs = require('fs');
const path = require('path');

const ICONS_DIR = path.resolve(__dirname, '../public/icons');

// 检查 sharp 是否安装
let sharp;
try {
  sharp = require('sharp');
} catch (e) {
  console.error('❌ 请先安装 sharp: npm install sharp --save-dev');
  process.exit(1);
}

// 转换配置
const conversions = [
  { input: 'icon-192x192.svg', output: 'icon-192x192.png', size: 192 },
  { input: 'icon-512x512.svg', output: 'icon-512x512.png', size: 512 },
  { input: 'apple-touch-icon.svg', output: 'apple-touch-icon.png', size: 180 },
  { input: 'favicon-32x32.svg', output: 'favicon-32x32.png', size: 32 },
];

async function convert() {
  console.log('开始转换 SVG → PNG...\n');

  for (const { input, output, size } of conversions) {
    const inputPath = path.join(ICONS_DIR, input);
    const outputPath = path.join(ICONS_DIR, output);

    if (!fs.existsSync(inputPath)) {
      console.log(`⚠️  跳过: ${input} 不存在`);
      continue;
    }

    try {
      await sharp(inputPath)
        .resize(size, size)
        .png()
        .toFile(outputPath);
      console.log(`✅ ${input} → ${output} (${size}x${size})`);
    } catch (e) {
      console.error(`❌ 转换失败: ${input}`, e.message);
    }
  }

  console.log('\n✅ 转换完成');
  console.log('\n生成的 PNG 图标:');
  conversions.forEach(({ output, size }) => {
    const outputPath = path.join(ICONS_DIR, output);
    if (fs.existsSync(outputPath)) {
      const stats = fs.statSync(outputPath);
      console.log(`  - ${output} (${size}x${size}, ${(stats.size / 1024).toFixed(2)} KB)`);
    }
  });
}

convert().catch(console.error);
