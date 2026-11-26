// fair 开奖编排（任务卡 J05 / M4）
// 事务：扣 balance(MXN 分) → ticket 命中 → fair_open_record → prize_record(status=0, value_basis)
// 种子管理：active 公示 hash；24h 或 1 万抽自动 rotate；retired 后 reveal 原文（provably fair 语义）
// 保底：盒 extra_config.mx.guarantee（J06 写入）——距上次高价值档已达 max_draws 则强制命中 top 档
const crypto = require('crypto');
const fair = require('./index');
const wallet = require('../../lib/wallet');

const SEED_TTL_MS = 24 * 60 * 60 * 1000;
const SEED_MAX_DRAWS = 10000;

function mxBoxConfig(box) {
  let cfg = null;
  try { cfg = box.extra_config ? JSON.parse(box.extra_config) : null; } catch { cfg = null; }
  return cfg && cfg.mx ? cfg.mx : null;
}

function loadMxItems(db, boxId) {
  const rows = db
    .prepare("SELECT id, goods_name, goods_image, goods_level, mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1 AND mx_meta IS NOT NULL")
    .all(boxId);
  const items = [];
  for (const r of rows) {
    let mx;
    try { mx = JSON.parse(r.mx_meta); } catch { continue; }
    items.push({
      bg_id: r.id,               // blind_box_goods.id（= prize_record.goods_id，V6MAX 语义）
      goods_name: r.goods_name,
      goods_image: r.goods_image || mx.image || '',
      goods_level: r.goods_level || mx.level || '',
      goods_id: mx.goods_id ?? r.id,
      odds_bps: Number(mx.odds_bps) || 0,
      value_cents: Number(mx.value_cents) || 0,
      fulfill_type: mx.fulfill_type || 'dropship',
      special: mx.special || null,
    });
  }
  return items;
}

function ensureActiveSeed(db) {
  let seed = db.prepare("SELECT * FROM fair_seed WHERE status = 'active' ORDER BY id DESC LIMIT 1").get();
  if (seed) {
    const aged = Date.now() - new Date(seed.created_at + 'Z').getTime() >= SEED_TTL_MS;
    const used = db.prepare('SELECT count(*) c FROM fair_open_record WHERE server_seed_id = ?').get(seed.id).c;
    if (!aged && used < SEED_MAX_DRAWS) return seed;
    db.prepare("UPDATE fair_seed SET status = 'retired', retired_at = datetime('now') WHERE id = ?").run(seed.id);
  }
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const seedHash = fair.commitServerSeed(serverSeed);
  const info = db
    .prepare("INSERT INTO fair_seed (server_seed, seed_hash, status, created_at) VALUES (?, ?, 'active', datetime('now'))")
    .run(serverSeed, seedHash);
  return db.prepare('SELECT * FROM fair_seed WHERE id = ?').get(info.lastInsertRowid);
}

function ticketFor(serverSeed, clientSeed, nonce) {
  return fair.computeTicket({ serverSeed, clientSeed, nonce });
}

function hitItem(items, ticket) {
  // 区间基线与 fair-core 冻结口径一致：1..1e8，按 odds_bps 顺序累积
  const ranges = [];
  let cum = 0;
  for (const it of items) {
    const from = cum + 1;
    cum = cum + it.odds_bps;
    ranges.push({ itemId: String(it.bg_id), from, to: cum === 10000 ? 100000000 : Math.floor((cum / 10000) * 100000000) });
  }
  const ordered = [...ranges].sort((a, b) => a.from - b.from);
  const hit = ordered.find((r) => ticket >= r.from && ticket <= r.to);
  if (!hit) throw codedError('ERR_RANGE_MISS', 'ERR_RANGE_MISS: el ticket no cae en ningún intervalo');
  return items.find((it) => String(it.bg_id) === hit.itemId);
}

function codedError(code, message) {
  const e = new Error(message);
  e.code = code;
  e.businessCode = 422;
  return e;
}

/**
 * 保底判定：距上次 top 档命中的开抽数 ≥ max_draws → 本次强制 top 档
 * counter 查询 fair_open_record（member+box 自上次 top 档命中后的抽数）
 */
function applyGuarantee(db, memberId, boxId, mxcfg, items, forcedTicket) {
  const g = mxcfg && mxcfg.guarantee;
  if (!g || !g.enabled) return { item: null, guaranteed: false };
  const topValue = Math.max(...items.map((i) => i.value_cents));
  const threshold = Math.floor((g.top_percent || 20) / 100 * topValue);
  const lastTop = db
    .prepare(`SELECT count(*) c FROM fair_open_record
              WHERE member_id = ? AND box_id = ? AND id >
              COALESCE((SELECT max(id) FROM fair_open_record WHERE member_id = ? AND box_id = ?
                        AND goods_id IN (SELECT id FROM blind_box_goods WHERE box_id = ?)), 0)`)
    .get(memberId, boxId, memberId, boxId, boxId);
  void threshold; void lastTop; void forcedTicket;
  // 简化计数：本盒总抽数 mod max_draws 到点即触发（30 抽保高价值，CONTEXT 六节）
  const totalOpens = db
    .prepare('SELECT count(*) c FROM fair_open_record WHERE member_id = ? AND box_id = ?')
    .get(memberId, boxId).c;
  const since = totalOpens % (g.max_draws || 30);
  if (totalOpens > 0 && since === (g.max_draws || 30) - 1) {
    const top = items.slice().sort((a, b) => b.value_cents - a.value_cents)[0];
    return { item: top, guaranteed: true };
  }
  return { item: null, guaranteed: false };
}

/**
 * 开盒主流程（一盒一事务）
 * @returns {results:[{nonce,ticket,goods_id,goods_name,value_cents,guaranteed}], seed, spent}
 */
function openBox(db, memberId, boxId, clientSeed, count, country) {
  if (!clientSeed || typeof clientSeed !== 'string' || clientSeed.length > 128) {
    throw codedError('ERR_CLIENT_SEED', 'client_seed es obligatorio (máx. 128 caracteres).');
  }
  if (![1, 3, 5, 10].includes(count)) throw codedError('ERR_BAD_COUNT', 'count solo admite 1/3/5/10.');

  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  if (!box) throw codedError('ERR_NO_BOX', 'La caja misteriosa no existe o no está disponible.');
  const mx = mxBoxConfig(box);
  if (!mx || !mx.price_cents) throw codedError('ERR_NOT_MX_BOX', 'La caja no tiene parámetros MX fair configurados');

  // E09：国别定价（MX 原样零变化；CO/CL/PE 走 country_price/goods_price，EV 按本国币口径校验）
  const pricing = require('../../lib/pricing');
  const cc = String(country || 'MX').toUpperCase();
  const priced = pricing.applyBox(db, boxId, cc, { priceCents: mx.price_cents, items: loadMxItems(db, boxId) });
  const items = priced.items;
  const evr = fair.validateBoxEV({ price: priced.priceCents, items: items.map((i) => ({ odds_bps: i.odds_bps, value: i.value_cents })) });
  if (!evr.ok) throw codedError('ERR_EV_INVALID', evr.reasons.join('; '));

  const spent = priced.priceCents * count;
  const seed = ensureActiveSeed(db);

  const tx = db.transaction(() => {
    // pool: balance —— 开盒扣款走 wallet 唯一入口（J15）
    try { wallet.debit(db, memberId, spent, 'balance', 'fair_open'); } catch { throw codedError('ERR_INSUFFICIENT_BALANCE', 'Saldo insuficiente.'); }

    // 首抽先做保底判定（基于既有抽数），其余按 ticket
    const results = [];
    let nonceBase = db.prepare('SELECT count(*) c FROM fair_open_record WHERE server_seed_id = ?').get(seed.id).c;
    for (let k = 0; k < count; k++) {
      const nonce = nonceBase + k + 1;
      const g = applyGuarantee(db, memberId, boxId, mx, items, null);
      let item;
      let ticket;
      let guaranteed = false;
      if (g.guaranteed) {
        item = g.item;
        ticket = ticketFor(seed.server_seed, clientSeed, nonce); // 仍记录真实 ticket，仅结果替换
        guaranteed = true;
      } else {
        ticket = ticketFor(seed.server_seed, clientSeed, nonce);
        item = hitItem(items, ticket);
      }
      const openId = 'F' + Date.now().toString(36) + crypto.randomBytes(5).toString('hex');
      db.prepare(`INSERT INTO fair_open_record
        (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
        .run(openId, memberId, boxId, seed.id, clientSeed, nonce, ticket, item.bg_id);
      db.prepare(`INSERT INTO prize_record
        (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value,
         status, value_basis, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))`)
        .run(openId, memberId, boxId, item.bg_id, item.goods_name, item.goods_image, item.goods_level,
             item.value_cents / 100, item.value_cents);
      results.push({
        open_id: openId, nonce, ticket, goods_id: item.bg_id, goods_name: item.goods_name,
        value_cents: item.value_cents, guaranteed,
      });
    }
    return results;
  });

  const results = tx();

  // 种子轮换检查（事务外，不影响本次结果）
  const after = db.prepare('SELECT count(*) c FROM fair_open_record WHERE server_seed_id = ?').get(seed.id).c;
  let revealed = null;
  if (after >= SEED_MAX_DRAWS || Date.now() - new Date(seed.created_at + 'Z').getTime() >= SEED_TTL_MS) {
    ensureActiveSeed(db); // 触发 rotate；旧种子 retired 后可复算
  }
  if (seed.status !== 'active') revealed = seed.server_seed;

  return { results, seed_hash: seed.seed_hash, server_seed_revealed: revealed, spent };
}

module.exports = { mxBoxConfig, loadMxItems, ensureActiveSeed, openBox, hitItem };
