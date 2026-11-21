// Add nullable provenance columns without inventing metadata for historical rows.
function ensureDrawAudit(db) {
 db.transaction(()=>{
  db.exec(`CREATE TABLE IF NOT EXISTS draw_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,
    box_id INTEGER,user_id INTEGER,prize_name TEXT,rate REAL DEFAULT 0,created_at TEXT DEFAULT (datetime('now')))`);
  const existing=new Set(db.prepare('PRAGMA table_info(draw_audit)').all().map(c=>c.name));
  for(const [name,type] of Object.entries({old_goods_id:'INTEGER',old_goods_name:'TEXT',old_goods_level:'TEXT',
   new_goods_id:'INTEGER',new_goods_name:'TEXT',new_goods_level:'TEXT',odds_id:'INTEGER',odds_group_id:'INTEGER',
   version_id:'INTEGER',snapshot_hash:'TEXT',redraw_count:'INTEGER'})){
   if(!existing.has(name))db.exec(`ALTER TABLE draw_audit ADD COLUMN ${name} ${type}`);
  }
  const prizeColumns=db.prepare('PRAGMA table_info(prize_record)').all();
  if(!prizeColumns.some(c=>c.name==='redraw_count'))db.exec('ALTER TABLE prize_record ADD COLUMN redraw_count INTEGER');
 }).immediate();
}
module.exports={ensureDrawAudit};
