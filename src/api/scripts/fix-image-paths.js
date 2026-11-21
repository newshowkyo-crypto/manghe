const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * 修复数据库中的图片路径
 *
 * 问题：数据库中的图片路径与实际文件名不匹配
 * 原因：下载时使用了不同的哈希算法
 * 解决：建立 原始URL -> 实际文件 的映射，更新数据库
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { getTestDbPath } = require('../lib/test-db');

// R3-P1-07: 支持 DB_PATH 环境变量
const DB_PATH=r13TestContext.dbPath;
const ASSETS_DIR = path.resolve(__dirname, '../../../assets');
const IMAGE_MAP_PATH = path.resolve(__dirname, '../../../assets/data/image_map.json');

const db = new Database(DB_PATH);

// 读取 image_map.json（原始 URL -> 本地相对路径）
const imageMap = JSON.parse(fs.readFileSync(IMAGE_MAP_PATH, 'utf-8'));
console.log(`image_map 条目: ${Object.keys(imageMap).length}`);

// 建立 本地相对路径 -> 实际文件路径 的映射
// 策略：对于每个 image_map 值，找到对应的实际文件
const pathMapping = {}; // 数据库中的路径 -> 实际文件路径

function findActualFile(relativePath) {
  // relativePath: images/ea/cf98d9d9...webp 或 assets/images/ea/...
  const normalized = relativePath.replace(/^assets\//, '');
  const fullPath = path.join(ASSETS_DIR, normalized);
  if (fs.existsSync(fullPath)) return relativePath;

  // 尝试找同目录下的文件
  const dir = path.dirname(fullPath);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp') && !f.includes('@'));
  if (files.length === 1) {
    const newRel = path.join(path.dirname(normalized), files[0]).replace(/\\/g, '/');
    return newRel;
  }
  return null;
}

// 收集所有需要修复的表和字段
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
const imageFields = ['goods_image', 'cover_image', 'image', 'avatar', 'logo', 'icon', 'image_bg', 'lottery_bg', 'footer_image', 'site_logo', 'banner_image'];

let totalFixed = 0;
let totalMissing = 0;
let totalUnchanged = 0;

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
      
      // 尝试从 image_map 找
      const mapped = findActualFile(currentPath);
      if (mapped && mapped !== currentPath) {
        const newFullPath = path.join(ASSETS_DIR, mapped.replace('assets/', ''));
        if (fs.existsSync(newFullPath)) {
          db.prepare(`UPDATE ${table} SET ${col.name} = ? WHERE id = ?`).run(mapped, row.id);
          totalFixed++;
          console.log(`  ✅ ${table}.${col.name} #${row.id}: ${currentPath} -> ${mapped}`);
        } else {
          totalMissing++;
        }
      } else {
        // 尝试模糊匹配：同目录下任意文件
        const dir = path.dirname(fullPath);
        if (fs.existsSync(dir)) {
          const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp') && !f.includes('@'));
          if (files.length > 0) {
            const newRel = path.join(path.dirname(currentPath), files[0]).replace(/\\/g, '/');
            db.prepare(`UPDATE ${table} SET ${col.name} = ? WHERE id = ?`).run(newRel, row.id);
            totalFixed++;
            console.log(`  ✅ ${table}.${col.name} #${row.id}: ${currentPath} -> ${newRel}`);
          } else {
            totalMissing++;
          }
        } else {
          totalMissing++;
        }
      }
    }
  }
}

console.log(`\n修复完成: ${totalFixed} 已修复, ${totalUnchanged} 无需修复, ${totalMissing} 缺失`);
db.close();
