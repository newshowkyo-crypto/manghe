import Database from 'better-sqlite3';
if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
  console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径，防止误碰库目录里的库）');
  process.exit(1);
}
const db = new Database(require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });
const needle = 'dbchj.oss-cn-beijing.aliyuncs.com';

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
let total = 0;

for (const t of tables) {
  let cols;
  try { cols = db.prepare(`PRAGMA table_info("${t}")`).all(); } catch { continue; }
  for (const c of cols.filter(c => /TEXT/i.test(c.type || ''))) {
    let rows;
    try {
      rows = db.prepare(
        `SELECT id, "${c.name}" AS v FROM "${t}" WHERE "${c.name}" LIKE ?`
      ).all(`%${needle}%`);
    } catch { continue; }
    if (!rows.length) continue;
    total += rows.length;
    console.log(`\n${t}.${c.name}  (${rows.length} 行)`);
    for (const r of rows.slice(0, 4)) {
      console.log(`   id=${r.id}  ${String(r.v).slice(0, 120)}`);
    }
  }
}
console.log(`\n总计引用行: ${total}`);
db.close();
