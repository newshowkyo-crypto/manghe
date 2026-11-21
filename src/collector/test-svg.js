import { rasterizeSvg, validateImage } from './lib/derive.js';
import fs from 'fs';
import path from 'path';
import os from 'os';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svg-test-'));

const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
  <rect width="400" height="400" fill="blue"/>
  <circle cx="200" cy="200" r="100" fill="yellow"/>
</svg>`;

const svgPath = path.join(tmpDir, 'test.svg');
fs.writeFileSync(svgPath, svgContent);

const rasterPath = path.join(tmpDir, 'rasterized.png');
const result = await rasterizeSvg(svgPath, rasterPath, 800);

console.log('result:', result);
console.log('exists:', fs.existsSync(rasterPath));

if (fs.existsSync(rasterPath)) {
  const validation = await validateImage(rasterPath);
  console.log('validation:', validation);
}
