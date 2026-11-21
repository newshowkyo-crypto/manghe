const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 修复数据库中的图片路径（v2 - 使用 image_map 反向映射）
 *
 * 策略：
 * 1. 读取 image_map.json（原始URL -> 本地相对路径）
 * 2. 建立 本地相对路径 -> 实际文件 的映射
 * 3. 对于数据库中每个路径，尝试通过 image_map 找到实际文件
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { getTestDbPath } = require('../lib/test-db');

// R3-P1-07: 支持 DB_PATH 环境变量
const DB_PATH=r13TestContext.dbPath;
const ASSETS_DIR = path.resolve(__dirname, '../../../assets');
const IMAGE_MAP_PATH = path.resolve(__dirname, '../../../assets/data/image_map.json');

const db = new Database(DB_PATH);

// 读取 image_map.json
const imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP_PATH, 'utf-8'));
console.log(`image_map 条目: ${Object.keys(imageMap).length}`);

// 建立 本地相对路径 -> 实际文件 的映射
// image_map 的值可能是 "images/ea/xxx.webp" 或 "assets/images/ea/xxx.webp"
const pathToActual = new Map();
for (const [origUrl, localPath] of Object.entries(imageMap)) {
  const normalized = localPath.replace(/^assets\//, '');
  const fullPath = path.join(ASSETS_DIR, normalized);
  if (fs.existsSync(fullPath)) {
    pathToActual.set(localPath, localPath);
    pathToActual.set(normalized, localPath);
  } else {
    // 尝试找同目录下的文件
    const dir = path.dirname(fullPath);
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp') && !f.includes('@'));
      if (files.length > 0) {
        const actual = path.join(path.dirname(normalized), files[0]).replace(/\\/g, '/');
        pathToActual.set(localPath, actual);
        pathToActual.set(normalized, actual);
      }
    }
  }
}

console.log(`有效映射: ${pathToActual.size}`);

// 收集所有需要修复的表和字段
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
const imageFields = ['goods_image', 'cover_image', 'image', 'avatar', 'logo', 'icon', 'image_bg', 'lottery_bg', 'footer_image', 'site_logo', 'banner_image', 'file_path'];

let totalFixed = 0;
let totalMissing = 0;
let totalUnchanged = 0;
const missingDirs = new Set();

for (const table of tables) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  for (const col of columns) {
    if (!imageFields.includes(col.name)) continue;
    
    const rows = db.prepare(`SELECT id, ${col.name} FROM ${table} WHERE ${col.name} IS NOT NULL AND ${col.name} != ''`).all();
    if (!rows.length) continue;
    
    for (const row of rows) {
      const currentPath = row[col.name];
      if (!currentPath || !currentPath.startsWith('assets/')) continue;
      
      const fullPath = path.join(ASSETS_DIR, currentPath.replace('assets/', ''));
      if (fs.existsSync(fullPath)) {
        totalUnchanged++;
        continue;
      }
      
      // 尝试从映射中找
      let found = pathToActual.get(currentPath) || pathToActual.get(currentPath.replace('assets/', ''));
      
      if (!found) {
        // 尝试找同目录下的文件
        const dir = path.dirname(fullPath);
        if (fs.existsSync(dir)) {
          const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp') && !f.includes('@'));
          if (files.length > 0) {
            found = path.join(path.dirname(currentPath), files[0]).replace(/\\/g, '/');
          }
        }
      }
      
      if (found) {
        const newFullPath = path.join(ASSETS_DIR, found.replace('assets/', ''));
        if (fs.existsSync(newFullPath)) {
          db.prepare(`UPDATE ${table} SET ${col.name} = ? WHERE id = ?`).run(found, row.id);
          totalFixed++;
        } else {
          totalMissing++;
          missingDirs.add(path.dirname(fullPath));
        }
      } else {
        totalMissing++;
        missingDirs.add(path.dirname(fullPath));
      }
    }
  }
}

console.log(`\n修复完成: ${totalFixed} 已修复, ${totalUnchanged} 无需修复, ${totalMissing} 缺失`);
if (missingDirs.size > 0) {
  console.log(`缺失目录 (${missingDirs.size}):`);
  for (const d of [...missingDirs].slice(0, 10)) {
    console.log(`  ${d}`);
  }
}
db.close();
