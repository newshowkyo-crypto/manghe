const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(path.resolve(process.env.DB_PATH || process.env.MX_DB_PATH));

const tables = ['blind_box', 'blind_box_goods', 'member', 'sys_config', 'banner', 'upload_file'];
const missing = [];
for (const table of tables) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  for (const col of cols) {
    if (!['goods_image','cover_image','image','avatar','logo','icon','image_bg','lottery_bg','footer_image','site_logo','banner_image','file_path'].includes(col.name)) continue;
    const rows = db.prepare(`SELECT id, ${col.name} FROM ${table} WHERE ${col.name} IS NOT NULL AND ${col.name} != ''`).all();
    for (const r of rows) {
      const p = r[col.name];
      if (p.startsWith('assets/')) {
        const full = path.resolve(__dirname, '../../../', p);
        if (!fs.existsSync(full)) {
          missing.push({ table, id: r.id, path: p, dir: path.dirname(full) });
        }
      }
    }
  }
}

const byDir = {};
for (const m of missing) {
  const d = m.dir;
  if (!byDir[d]) byDir[d] = [];
  byDir[d].push(m);
}

console.log('缺失总数:', missing.length);
console.log('涉及目录:', Object.keys(byDir).length);
for (const [dir, items] of Object.entries(byDir).slice(0, 30)) {
  const dirExists = fs.existsSync(dir);
  console.log(`  ${dir}: ${items.length} 个 ${dirExists ? '(目录存在)' : '(目录不存在)'}`);
  if (dirExists) {
    const files = fs.readdirSync(dir);
    console.log(`    有 ${files.length} 个文件，示例: ${files.slice(0, 3).join(', ')}`);
  }
}
db.close();
