/**
 * 奖品等级映射：把中文奖品名归类为标准稀有度等级
 *
 * 目标站实际等级体系（从 35 个奖品名归纳）：
 *   神话款 / 传说款 / 传说 / 史诗 / 普通款 / 普通   → 显式稀有度
 *   A赏 ~ L赏                                   → 一番赏赏位等级（A 最高）
 *   N碰（N=0..14）                              → 对对碰配对数
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const SRC = 'E:/逆向/github/v6max-probe/admin_pages/admin_compliance_probability_version.html';
const db = new Database('E:/逆向/1/database/v6max.db');
db.pragma('journal_mode = WAL');

/** 显式稀有度 → 标准等级 + 权重序号 */
const RARITY = {
  '神话款': { level: 'UR',  tier: 6 },
  '神话':   { level: 'UR',  tier: 6 },
  '传说款': { level: 'SSR', tier: 5 },
  '传说':   { level: 'SSR', tier: 5 },
  '史诗':   { level: 'SR',  tier: 4 },
  '史诗款': { level: 'SR',  tier: 4 },
  '普通款': { level: 'R',   tier: 2 },
  '普通':   { level: 'R',   tier: 2 },
  '隐藏':   { level: 'SSR', tier: 5 },
};

/** 一番赏 A赏~L赏：A 最高 */
const SHANG = 'ABCDEFGHIJKL';

/** 对对碰 N碰 */
const PENG = /^(\d+)碰$/;

function classify(name) {
  const n = String(name || '').trim();
  if (!n) return { level: null, tier: 0, tag: null };

  if (RARITY[n]) return { level: RARITY[n].level, tier: RARITY[n].tier, tag: 'rarity' };

  const pm = n.match(PENG);
  if (pm) {
    const cnt = parseInt(pm[1], 10);
    // 碰数越大越稀有
    const tier = Math.max(1, Math.min(6, Math.round((15 - cnt) / 15 * 5) + 1));
    return { level: `P${cnt}`, tier, tag: 'ddp' };
  }

  const sm = n.match(/^([A-L])赏$/i);
  if (sm) {
    const idx = SHANG.indexOf(sm[1].toUpperCase());
    if (idx >= 0) return { level: sm[1].toUpperCase() + '赏', tier: 6 - idx, tag: 'ichiban' };
  }

  return { level: null, tier: 0, tag: null };
}

/* ---- 回填 blind_box_goods ---- */
const rows = db.prepare('SELECT id, goods_name, goods_level FROM blind_box_goods').all();
const upd = db.prepare('UPDATE blind_box_goods SET goods_level = ?, level = ? WHERE id = ?');
let n = 0, byTag = {};
const tx = db.transaction(() => {
  for (const r of rows) {
    const c = classify(r.goods_name);
    if (!c.level) continue;
    upd.run(c.level, c.level, r.id);
    byTag[c.tag] = (byTag[c.tag] || 0) + 1;
    n++;
  }
});
tx();

console.log(`已回填等级 ${n}/${rows.length} 条`);
console.log('分类统计:', byTag);

/* ---- 等级字典落库到 sys_config 供前端读取 ---- */
const upsertCfg = db.prepare(`
  INSERT INTO sys_config (\`key\`, value, group_name, label, updated_at)
  VALUES (?, ?, 'prize_level', ?, datetime('now'))
  ON CONFLICT(\`key\`) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
`);
const levels = {};
for (const r of db.prepare("SELECT DISTINCT goods_level FROM blind_box_goods WHERE goods_level IS NOT NULL AND goods_level <> ''").all()) {
  levels[r.goods_level] = levels[r.goods_level] || 0;
  levels[r.goods_level]++;
}
const dict = Object.entries(levels)
  .map(([k, v]) => ({ code: k, name: k, count: v }))
  .sort((a, b) => b.count - a.count);
upsertCfg.run('prize_level_dict', JSON.stringify(dict), '奖品等级字典');
console.log(`等级字典: ${dict.length} 个 →`, dict.slice(0, 8).map(d => `${d.code}(${d.count})`).join(' '));

db.close();
