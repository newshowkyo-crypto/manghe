/**
 * 导入探查产物中的运营配置类数据（协议/广告/前端按钮/盲盒/爬塔/福利池/投诉/商城等）
 *
 * 数据源：src/probe/out/h5 各页 net.json 的真实 API 响应体
 * 特点：这些是目标站「当前生效」的运营配置，直接落库即可驱动前端。
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

const ROOT = 'E:/逆向/1';
const PROBE = path.join(ROOT, 'src/probe/out/h5');
const db = new Database(path.join(ROOT, 'database/v6max.db'));
db.pragma('journal_mode = WAL');

const imageMap = fs.existsSync(path.join(ROOT, 'assets/data/image_map.json'))
  ? JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/image_map.json'), 'utf8')) : {};

function localUrl(u) {
  if (!u) return '';
  if (u.startsWith('/')) return u;
  const hit = imageMap[u];
  if (!hit) return u;
  const rel = typeof hit === 'string' ? hit : hit.webp;
  return rel ? '/assets/' + String(rel).replace(/\\/g, '/') : u;
}

/* ---------- 收集响应 ---------- */
const resp = [];
for (const slug of fs.readdirSync(PROBE)) {
  const nf = path.join(PROBE, slug, 'net.json');
  if (!fs.existsSync(nf)) continue;
  let items;
  try { items = JSON.parse(fs.readFileSync(nf, 'utf8')); } catch { continue; }
  if (!Array.isArray(items)) continue;
  for (const it of items) {
    if (it.status !== 200 || !it.url) continue;
    let b = it.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch { continue; } }
    if (!b || typeof b !== 'object') continue;
    resp.push({ slug, url: it.url, body: b });
  }
}
console.log(`响应总数: ${resp.length}`);

function match(re) { return resp.filter(r => re.test(r.url)); }
const R = {};
const bump = (k, n = 1) => { R[k] = (R[k] || 0) + n; };

function ins(table, row, pk = 'id') {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const shared = Object.keys(row).filter(c => cols.includes(c));
  if (!shared.length) { R['_nomap_' + table] = (R['_nomap_' + table] || 0) + 1; return false; }
  const sql = `INSERT INTO ${table} (${shared.map(c => `"${c}"`).join(',')}) VALUES (${shared.map(() => '?').join(',')})` +
    ` ON CONFLICT("${pk}") DO UPDATE SET ${shared.filter(c => c !== pk).map(c => `"${c}"=excluded."${c}"`).join(',') || `"${pk}"=excluded."${pk}"`}`;
  try {
    db.prepare(sql).run(...shared.map(c => row[c] === undefined ? null : row[c]));
    return true;
  } catch (e) {
    console.error(`  [ins失败] ${table}: ${e.message}`);
    R['_err_' + table] = (R['_err_' + table] || 0) + 1;
    return false;
  }
}

const bumpUnused = null;

/* ---------- 1. 协议 agreement ---------- */
const agrs = new Map();
for (const r of match(/get_agreement/)) {
  const d = r.body?.data;
  if (d && d.id) agrs.set(d.id, d);
}
for (const a of agrs.values()) {
  if (ins('agreement', {
    id: a.id, keyword: a.keyword, name: a.keyword, type: a.keyword || '_rule', title: a.title, title_en: a.title_en, title_es: a.title_es,
    content: a.content, content_en: a.content_en, content_es: a.content_es,
    status: 1, sort: a.id, create_time: a.create_time, update_time: a.update_time,
  })) bump('agreement');
}

/* ---------- 2. 广告 advert ---------- */
const advs = new Map();
for (const r of match(/get_advert/)) {
  const d = r.body?.data;
  if (Array.isArray(d)) for (const a of d) if (a?.id) advs.set(a.id, a);
}
for (const a of advs.values()) {
  if (ins('advert', {
    id: a.id, name: a.name, name_en: a.name_en, name_es: a.name_es,
    position: 'home_carousel', link: a.link_url || '0',
    image: localUrl(a.image), cover: localUrl(a.image),
    text_config: a.text_config, text_config_en: a.text_config_en, text_config_es: a.text_config_es,
    link_url: a.link_url, link_url_type: a.link_url_type, sort: a.sort, type: a.type, status: a.status,
    news_id: a.news_id, a_type: a.a_type, z_id: a.z_id,
    create_time: a.create_time, update_time: a.update_time,
  })) bump('advert');
}

/* ---------- 3. 前端按钮 front_button ---------- */
const btns = new Map();
for (const r of match(/get_front_buttons/)) {
  const d = r.body?.data;
  if (d && typeof d === 'object') {
    for (const [scene, arr] of Object.entries(d)) {
      if (!Array.isArray(arr)) continue;
      for (const b of arr) if (b?.id) btns.set(b.id, b);
    }
  }
}
for (const b of btns.values()) {
  if (ins('front_button', {
    id: b.id, scene: b.scene, code: b.code, key: b.code || b.scene, label: b.title, icon: b.image || '',
    title: b.title, title_en: b.title_en, title_es: b.title_es,
    image: localUrl(b.image), action_type: b.action_type, action_value: b.action_value,
    module_key: b.module_key, style: JSON.stringify(b.style || {}), sort: b.sort, status: 1,
  })) bump('front_button');
}

/* ---------- 4. 盲盒（API 版，含 buy_data / label / footer_image 等） ---------- */
const boxes = new Map();
for (const r of match(/get_hot_blind_box|get_blind_box_by_type/)) {
  const d = r.body?.data;
  if (Array.isArray(d)) for (const b of d) if (b?.id) boxes.set(b.id, b);
}
// 确保 odds_group 外键存在（API 盲盒引用了库中缺失的组）
const existingGroups = new Set(db.prepare('SELECT id FROM odds_group').all().map(r => r.id));
const insGroup = db.prepare(
  `INSERT OR IGNORE INTO odds_group (id, name, created_at) VALUES (?, ?, datetime('now'))`
);
for (const b of boxes.values()) {
  const gid = b.odds_group_id;
  if (gid && !existingGroups.has(gid)) {
    try { insGroup.run(gid, b.title || `概率组 ${gid}`); existingGroups.add(gid); bump('odds_group'); }
    catch (e) { console.error(`  [odds_group失败] ${gid}: ${e.message}`); }
  }
}

for (const b of boxes.values()) {
  const img = localUrl(b.image), foot = localUrl(b.footer_image);
  if (ins('blind_box', {
    id: b.id, name: b.title, title: b.title, name_en: b.title_en, title_es: b.title_es,
    cover_image: img, image: img, footer_image: foot,
    label: b.label, label_en: b.label_en, label_es: b.label_es,
    price: Number(b.price || 0), integral_price: Number(b.integral_price || 0),
    original_price: Number(b.original_price || 0), value_range: b.value_range,
    buy_data: b.buy_data ? JSON.stringify(b.buy_data) : null,
    odds_group_id: b.odds_group_id, is_new_user_discount: b.is_new_user_discount,
    sort: b.sort, status: b.status ?? 1, box_type: b.type ?? 'normal',
    integral2_dikou_rmb: b.integral2_dikou_rmb,
  })) bump('blind_box');
}

/* ---------- 5. 盲盒奖品关联（blind_box_goods 关联行） ---------- */
// 先补建关联行引用但库中不存在的盲盒（满足 box_id 外键）
const existingBoxes = new Set(db.prepare('SELECT id FROM blind_box').all().map(r => r.id));
const insBox = db.prepare(
  `INSERT OR IGNORE INTO blind_box (id, name, cover_image, status, sort, box_type, price)
   VALUES (?, ?, '', 1, 0, 'normal', 0)`
);
const bg = new Map();
for (const r of match(/get_blind_box_goods/)) {
  const d = r.body?.data;
  const list = d?.goods_list || (Array.isArray(d) ? d : []);
  for (const g of list) if (g?.id) bg.set(g.id, g);
}
for (const g of bg.values()) {
  if (g.blind_box_id && !existingBoxes.has(g.blind_box_id)) {
    try { insBox.run(g.blind_box_id, `盲盒 ${g.blind_box_id}`); existingBoxes.add(g.blind_box_id); bump('blind_box_stub'); }
    catch (e) { console.error(`  [box补建失败] ${g.blind_box_id}: ${e.message}`); }
  }
  if (ins('blind_box_goods', {
    id: g.id, box_id: g.blind_box_id, goods_id: g.goods_id, status: g.status ?? 1,
    odds_id: g.odds_id, is_lord_certificate: g.is_lord_certificate, tower_effect: g.tower_effect,
    goods_image: localUrl(g.goods_image), goods_price: Number(g.goods_price || 0),
    lottery_bg: localUrl(g.lottery_bg), stock: g.stock,
    goods_name: g.goods_title_text, goods_level: g.odds_title_text,
    rate: g.rate != null ? Number(g.rate) : 0,
    demo_rate: g.demo_rate != null ? Number(g.demo_rate) : 0,
    star_rate: g.star_rate != null ? Number(g.star_rate) : 0,
    sort: g.odds_sort_text != null ? Number(g.odds_sort_text) || 0 : 0,
  })) bump('blind_box_goods');
}

/* ---------- 6. 爬塔配置 pata_config ---------- */
const pata = match(/pata_config/)[0]?.body?.data;
if (pata && typeof pata === 'object') {
  for (const [lv, c] of Object.entries(pata)) {
    if (!c?.id) continue;
    const bb = c.blindbox || {};
    if (ins('tower_level', {
      id: c.id, level: c.level, level_no: c.level, box_id: c.blind_box_id, blind_box_id: c.blind_box_id,
      reward_type: 'goods', reward_id: 0, reward_qty: 1,
      prob_up: Number(c.prob_up || 0), prob_same: Number(c.prob_same || 0), prob_down: Number(c.prob_down || 0),
      desc_text: c.desc, desc_en: c.desc_en, desc_es: c.desc_es,
      consecutive_up_bonus: c.consecutive_up_bonus, consecutive_up_threshold: c.consecutive_up_threshold,
      drop_safety_enabled: c.drop_safety_enabled, drop_safety_count: c.drop_safety_count,
      hidden_prize_goods_id: c.hidden_prize_goods_id,
      hidden_prize_label: c.hidden_prize_label, hidden_prize_label_en: c.hidden_prize_label_en,
      name: bb.title, cover_image: localUrl(bb.image),
      create_time: c.create_time, update_time: c.update_time,
    })) bump('tower_level');
  }
}

/* ---------- 7. 福利池 welfare_pool ---------- */
const wp = match(/welfare_pool\/list/)[0]?.body?.data?.list || [];
for (const p of wp) {
  const bb = p.box_info || {};
  if (ins('welfare_pool', {
    id: p.id, pool_name: p.pool_name, name: p.pool_name, threshold: Number(p.daily_consumption || 0),
    current_val: 0, pool_name_en: p.pool_name_en, pool_name_es: p.pool_name_es,
    cover: localUrl(p.cover), image: localUrl(p.cover), box_id: p.box_id,
    daily_consumption: Number(p.daily_consumption || 0),
    desc_text: p.description, desc_en: p.description_en, desc_es: p.description_es,
    status: p.status, create_time: p.create_time,
  })) bump('welfare_pool');
  if (bb.id) {
    if (ins('blind_box', {
      id: bb.id, name: bb.title, title: bb.title, name_en: bb.title_en, title_es: bb.title_es,
      cover_image: localUrl(bb.image), image: localUrl(bb.image), info: bb.info, status: bb.status ?? 1,
    })) bump('blind_box');
  }
}

/* ---------- 8. 投诉配置（存 sys_config） ---------- */
const cc = match(/get_complaint_config/)[0]?.body?.data;
if (cc) {
  const upsert = db.prepare(
    `INSERT INTO sys_config (\`key\`, value, group_name, label, updated_at)
     VALUES (?, ?, 'complaint', ?, datetime('now'))
     ON CONFLICT(\`key\`) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`
  );
  upsert.run('complaint_config', JSON.stringify(cc), '投诉配置');
  // 原因写入独立表
  for (const g of ['box_reasons', 'order_reasons', 'goods_reasons', 'reasons']) {
    if (!Array.isArray(cc[g])) continue;
    for (const reason of cc[g]) {
      if (!reason?.id) continue;
      if (ins('complaint_reason', {
        id: reason.id, order_category: reason.order_category,
        reason_text: reason.reason_text, reason_text_en: reason.reason_text_en, reason_text_es: reason.reason_text_es,
        sort: reason.sort, status: reason.status,
      })) bump('complaint_reason');
    }
  }
  bump('complaint_config');
}

/* ---------- 9. 排行榜（配置） ---------- */
const ri = match(/get_rank_info/)[0]?.body?.data;
if (ri) {
  const upsert = db.prepare(
    `INSERT INTO sys_config (\`key\`, value, group_name, label, updated_at)
     VALUES (?, ?, 'rank', ?, datetime('now'))
     ON CONFLICT(\`key\`) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`
  );
  upsert.run('rank_profile', JSON.stringify(ri.profile || {}), '排行榜个人资料');
  bump('rank_profile');
}

/* ---------- 汇总 ---------- */
console.log('\n=== 导入结果 ===');
Object.entries(R).forEach(([k, v]) => console.log(`${k.padEnd(22)}: ${v}`));

const stats = {};
for (const t of ['agreement', 'advert', 'front_button', 'blind_box', 'blind_box_goods',
  'tower_level', 'welfare_pool', 'goods', 'goods_category', 'probability_version', 'sys_config', 'member']) {
  try { stats[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c; } catch { stats[t] = 'ERR'; }
}
console.log('\n库内统计:', JSON.stringify(stats));
db.close();
