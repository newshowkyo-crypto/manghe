/**
 * 导入权威奖品数据 v2（源：assets/data/source_goods.json）
 *
 * 相对旧版改进：
 *  1) 用 `odds_id` 作为「奖品 ↔ 等级」的外键（而非 goods_level 字符串匹配）
 *  2) 奖品名取 goods_title_text，等级名取 odds_title_text
 *  3) 图片本地化（image_map.json）
 *  4) 概率仍由 rebuild-probability.js 按 odds_item.rate 分摊
 */
import fs from 'fs';
import Database from 'better-sqlite3';

const db = new Database('E:/逆向/1/database/v6max.db');
db.pragma('foreign_keys = OFF');

const SRC = JSON.parse(fs.readFileSync('E:/逆向/1/assets/data/source_goods.json', 'utf8'));
const MAP = JSON.parse(fs.readFileSync('E:/逆向/1/assets/data/image_map.json', 'utf8'));

const loc = (u) => {
  if (!u || typeof u !== 'string') return null;
  if (!/^https?:\/\//.test(u)) return u;
  return MAP[u] || null;
};

const R = { goods: 0, odds: 0, boxes: 0, skipped: 0 };

// ---- 1. 盲盒（已存在则只更新名称） ----
const findBox = db.prepare('SELECT id, price FROM blind_box WHERE id = ?');
const upsertBox = db.prepare(`
  UPDATE blind_box SET name = @name, title = @name WHERE id = @id
`);
const insertBox = db.prepare(`
  INSERT INTO blind_box (id, name, title, price, status, created_at)
  VALUES (@id, @name, @name, 0, 1, datetime('now'))
`);
for (const b of SRC.boxes) {
  if (!b.id || !b.name) continue;
  const name = String(b.name).trim();
  const ex = findBox.get(b.id);
  if (ex) upsertBox.run({ id: b.id, name });
  else insertBox.run({ id: b.id, name });
  R.boxes++;
}

// ---- 2. 等级条目 ----
const upsertOdds = db.prepare(`
  INSERT INTO odds_item (id, odds_id, group_id, box_id, title, rate, demo_rate, star_rate,
                         active_rate, rate_field, sort, image, image_bg, lottery_bg, status, update_time)
  VALUES (@id, @id, @group_id, @box_id, @title, @rate, @demo_rate, @star_rate,
          @active_rate, 'rate', @sort, @image, @image_bg, @lottery_bg, 1, 0)
  ON CONFLICT(id) DO UPDATE SET
    group_id=excluded.group_id, box_id=excluded.box_id, title=excluded.title,
    sort=excluded.sort, image=excluded.image, image_bg=excluded.image_bg,
    lottery_bg=excluded.lottery_bg
`);

// ---- 3. 奖品 ----
const upsertGoods = db.prepare(`
  INSERT INTO blind_box_goods
    (id, box_id, goods_name, name_en, goods_level, level, rate, probability, demo_rate, star_rate,
     goods_image, image, image_bg, lottery_bg, odds_lottery_bg_text, stock, prize_value, value,
     sort, row_type, odds_group_id, probability_version_id, odds_id, odds_title_text, odds_sort_text,
     is_lord_certificate, tower_effect, status, created_at)
  VALUES (@id, @box_id, @goods_name, NULL, @goods_level, @goods_level, @rate, @rate, @demo_rate, @star_rate,
          @goods_image, @image, @image_bg, @lottery_bg, @odds_lottery_bg_text, @stock, @prize_value, @prize_value,
          @sort, 'prize', @odds_group_id, @probability_version_id, @odds_id, @odds_title_text, @odds_sort_text,
          @is_lord_certificate, @tower_effect, @status, datetime('now'))
  ON CONFLICT(id) DO UPDATE SET
    box_id=excluded.box_id, goods_name=excluded.goods_name, goods_level=excluded.goods_level,
    level=excluded.level, goods_image=excluded.goods_image, image=excluded.image,
    image_bg=excluded.image_bg, lottery_bg=excluded.lottery_bg,
    odds_lottery_bg_text=excluded.odds_lottery_bg_text,
    stock=excluded.stock, prize_value=excluded.prize_value, value=excluded.value, sort=excluded.sort,
    odds_group_id=excluded.odds_group_id, probability_version_id=excluded.probability_version_id,
    odds_id=excluded.odds_id, odds_title_text=excluded.odds_title_text, odds_sort_text=excluded.odds_sort_text,
    is_lord_certificate=excluded.is_lord_certificate, tower_effect=excluded.tower_effect,
    status=excluded.status
`);

const tx = db.transaction(() => {
  // 等级权重来自生效概率快照
  const pvByOdds = new Map();
  const pvs = db.prepare('SELECT id, odds_group_id, snapshot_data FROM probability_version').all();
  for (const pv of pvs) {
    let s; try { s = JSON.parse(pv.snapshot_data); } catch { continue; }
    const arr = s.odds || s.odds_list || [];
    for (const o of arr) {
      const oid = Number(o.id);
      if (!oid || pvByOdds.has(oid)) continue;
      pvByOdds.set(oid, {
        rate: Number(o.rate || 0),
        group: Number(o.group_id ?? o.odds_group_id ?? pv.odds_group_id ?? 0),
        pvid: pv.id,
        sort: Number(o.sort || 0),
        demo: Number(o.demo_rate ?? o.rate ?? 0),
        star: Number(o.star_rate ?? o.rate ?? 0),
      });
    }
  }
  console.log(`快照中等级条目: ${pvByOdds.size}`);

  for (const o of SRC.odds) {
    const pv = pvByOdds.get(Number(o.id));
    upsertOdds.run({
      id: o.id,
      group_id: pv?.group ?? 0,
      box_id: o.box_id ?? null,
      title: String(o.title ?? '').trim(),
      rate: pv?.rate ?? 0,
      demo_rate: pv?.demo ?? 0,
      star_rate: pv?.star ?? 0,
      active_rate: pv?.rate ?? 0,
      sort: pv?.sort ?? o.sort ?? 0,
      image: loc(o.image),
      image_bg: loc(o.image_bg),
      lottery_bg: loc(o.lottery_bg),
    });
    R.odds++;
  }

  for (const g of SRC.goods) {
    if (!g.id || !g.blind_box_id) { R.skipped++; continue; }
    const pv = pvByOdds.get(Number(g.odds_id));
    const img = loc(g.goods_image);
    const lv = g.odds_title_text ?? null;
    upsertGoods.run({
      id: g.id,
      box_id: g.blind_box_id,
      goods_name: String(g.goods_title_text ?? '').trim() || `奖品${g.id}`,
      goods_level: lv, level: lv,
      rate: 0, probability: 0,
      demo_rate: pv?.demo ?? 0, star_rate: pv?.star ?? 0,
      goods_image: img, image: img,
      image_bg: loc(g.odds_image_bg_text),
      lottery_bg: loc(g.lottery_bg) || loc(g.odds_lottery_bg_text),
      odds_lottery_bg_text: loc(g.odds_lottery_bg_text),
      stock: g.stock ?? -1,
      prize_value: Number(g.goods_price || 0),
      sort: g.odds_sort_text ?? 0,
      odds_group_id: pv?.group ?? 0,
      probability_version_id: pv?.pvid ?? null,
      odds_id: g.odds_id ?? null,
      odds_title_text: g.odds_title_text ?? null,
      odds_sort_text: g.odds_sort_text ?? null,
      is_lord_certificate: g.is_lord_certificate ?? 0,
      tower_effect: g.tower_effect ?? 0,
      status: g.status ?? 1,
    });
    R.goods++;
  }
});
tx();

console.log(`导入: 盲盒 ${R.boxes} | 等级 ${R.odds} | 奖品 ${R.goods} | 跳过 ${R.skipped}`);

const st = db.prepare(`
  SELECT COUNT(*) t,
         SUM(CASE WHEN goods_image IS NOT NULL AND goods_image<>'' THEN 1 ELSE 0 END) img,
         SUM(CASE WHEN lottery_bg IS NOT NULL AND lottery_bg<>'' THEN 1 ELSE 0 END) bg,
         SUM(CASE WHEN odds_id IS NOT NULL THEN 1 ELSE 0 END) oid
  FROM blind_box_goods`).get();
console.log(`blind_box_goods: ${st.t} 条 | 有图 ${st.img} | 有背景 ${st.bg} | 有 odds_id ${st.oid}`);

const remote = db.prepare(`
  SELECT COUNT(*) c FROM blind_box_goods
  WHERE goods_image LIKE 'http%' OR lottery_bg LIKE 'http%' OR image LIKE 'http%'`).get().c;
console.log(`仍为远程 URL 的奖品行: ${remote}`);

console.log(`odds_item: ${db.prepare('SELECT COUNT(*) c FROM odds_item').get().c} 条`);
console.log(`覆盖盲盒: ${db.prepare('SELECT COUNT(DISTINCT box_id) c FROM blind_box_goods').get().c} 个`);

db.close();
