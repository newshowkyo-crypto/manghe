// fair 三端点（任务卡 J05 / API规格 §4）：概率公示 + provably fair 开盒 + 复算
// 响应格式全站统一 {code, msg, data}；金额 MXN 整数分，odds bps
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const fair = require('../services/fair');
const openService = require('../services/fair/open-service');
const campaigns = require('../lib/campaigns');
const capi = require('../services/capi');
const flash = require('../lib/campaigns/flash-window');

const router = express.Router();

// GET /api/fair/opens — 会员开盒记录（LOOP-K N04 / G-12：「我的订单」展示本站有效记录；不得返回 server_seed）
router.get("/opens", authMiddleware, (req, res) => {
  try {
    const db = getDB();
    let page = Number(req.query.page || 1);
    let limit = Number(req.query.limit || 20);
    if (!Number.isSafeInteger(page) || page < 1) page = 1;
    if (!Number.isSafeInteger(limit) || limit < 1) limit = 20;
    if (limit > 50) limit = 50;
    const memberId = req.user.id;
    const total = db.prepare("SELECT COUNT(*) c FROM fair_open_record WHERE member_id = ?").get(memberId).c;
    const rows = db.prepare(`
      SELECT f.id, f.open_id, f.box_id, b.name AS box_name, f.created_at,
             f.goods_id, p.goods_name, p.goods_image, p.goods_level,
             p.value_basis, p.id AS prize_id, p.status AS prize_status,
             f.nonce, f.ticket, fs.seed_hash
      FROM fair_open_record f
      LEFT JOIN blind_box b ON b.id = f.box_id
      LEFT JOIN prize_record p ON p.order_no = f.open_id
      LEFT JOIN fair_seed fs ON fs.id = f.server_seed_id
      WHERE f.member_id = ?
      ORDER BY f.id DESC LIMIT ? OFFSET ?
    `).all(memberId, limit, (page - 1) * limit);
    const list = rows.map((r) => ({
      open_id: r.open_id,
      box_id: r.box_id,
      box_name: r.box_name || null,
      created_at: r.created_at,
      goods_id: r.goods_id,
      goods_name: r.goods_name || null,
      goods_image: r.goods_image || null,
      goods_level: r.goods_level || null,
      value_cents: r.value_basis != null ? Number(r.value_basis) : null,
      prize_id: r.prize_id || null,
      prize_status: r.prize_status != null ? Number(r.prize_status) : null,
      nonce: r.nonce,
      ticket: r.ticket,
      seed_hash: r.seed_hash || null,
    }));
    return res.json({ code: 200, msg: "success", data: { total, page, limit, list } });
  } catch (e) {
    console.error("[fair/opens]", e.message);
    return res.json({ code: 500, msg: "Error interno del servidor", data: null });
  }
});

// GET /api/fair/box/:id — 概率公示（约束 A3：每盒每物品精确赔率公开）
router.get('/box/:id', (req, res) => {
  try {
    const db = getDB();
    const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(req.params.id);
    if (!box) return res.json({ code: 404, msg: 'Caja no encontrada o desactivada', data: null });
    const mx = openService.mxBoxConfig(box);
    if (!mx || !mx.price_cents) {
      return res.json({ code: 422, msg: 'ERR_NOT_MX_BOX: Caja sin parámetros MX fair', data: null });
    }
    const items = openService.loadMxItems(db, box.id);
    // N47（红线 14/G-14）：一批奖品各自有没有合法估值来源，一次批量查询（此前在 items.map 里逐个奖品查询）
    const msrpSources = require('../lib/msrp-source').sourcesForGoods(db, items.map((i) => i.goods_id).filter((x) => x != null));
    const evr = fair.validateBoxEV({
      price: mx.price_cents,
      items: items.map((i) => ({ odds_bps: i.odds_bps, value: i.value_cents })),
    });
    if (!evr.ok) return res.json({ code: 422, msg: evr.reasons.join('; '), data: null });

    const seed = openService.ensureActiveSeed(db);
    return res.json({
      code: 200, msg: 'success',
      data: {
        box_id: box.id,
        name: box.name,
        price_mx: mx.price_cents,
        ev_mx: evr.ev,
        guarantee: mx.guarantee || null,
        items: items.map((i) => {
          // N47（红线 14/G-14）：槽位对应的奖品没有合法估值来源时，对外不给估值（msrp_mx: null）；
          // 打款基数（槽位面值 value_basis，开盒时快照进 prize_record）不受影响。列不存在/行不存在按无来源处理。
          const goodsId = i.goods_id != null ? Number(i.goods_id) : null;
          const src = goodsId != null ? msrpSources.get(goodsId) : null;
          const shown = src && src.source && Number(src.msrp_mx) > 0 ? src.msrp_mx : null;
          return {
            goods_id: i.bg_id, goods_name: i.goods_name, goods_image: i.goods_image,
            odds_bps: i.odds_bps, msrp_mx: shown, fulfill_type: i.fulfill_type,
          };
        }),
        server_seed_hash: seed.seed_hash,
      },
    });
  } catch (e) {
    console.error('[fair/box]', e.code || e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// POST /api/fair/open — 开盒（主转化 FirstOpen 判定点，J31 接事件）
router.post('/open', authMiddleware, async (req, res) => {
  try {
    const db = getDB();
    if (!req.user || !req.user.id) return res.json({ code: 401, msg: 'No autenticado', data: null });
    const { box_id, client_seed, count } = req.body || {};
    // run 盒占号（K10 / M22-B）：占不到号 422（在扣款事务前，幂等）
    const runClaim = require('../services/fair/box-run').occupyRun(db, Number(box_id), req.user.id);
    const pricing = require('../lib/pricing');
    const r = openService.openBox(db, req.user.id, Number(box_id), client_seed, Number(count) || 1, pricing.countryOf(db, req.user.id)); // E09 会员币种开盒
    // Last One 特别奖（占到最后一个号）
    if (runClaim.last_one) {
      try { require('../services/fair/box-run').grantLastOne(db, req.user.id, Number(box_id), r.results[0].open_id); } catch (e) { console.error('[fair] last_one:', e.message); }
    }
    // 活动钩子（J27：首开券/连开倍率/回收再开/KOL 房；try/catch 不影响开盒响应）
    try {
      const boxPrice = Math.floor((r.spent || 0) / Math.max(1, (r.results || []).length));
      await campaigns.onFirstOpen(db, req.user.id);
      await campaigns.onOpen(db, req.user.id, Number(count) || 1, r.results || [], boxPrice, Number(box_id));
      // 闪电窗加成（K16/M22-C：窗内 ×2 等额返 balance）
      try { const fw = flash.activeWindow(new Date()); await flash.onOpen(db, req.user.id, boxPrice, fw.active); } catch (e) { console.error('[fair] flash:', e.message); }
      // FirstOpen 主转化（J31：首次成功开盒 → emit；value=盒价，不可关改名）
      if (db.prepare('SELECT count(*) c FROM fair_open_record WHERE member_id = ?').get(req.user.id).c === (r.results || []).length) {
        const attr = db.prepare('SELECT click_id FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(req.user.id);
        await capi.emit(db, 'FirstOpen', { click_id: attr && attr.click_id, member_id: req.user.id, value: boxPrice, currency: (require('../lib/currency').currencyForCountry(pricing.countryOf(db, req.user.id)) || 'MXN') });
      }
    } catch (e) { console.error('[fair] campaign hooks:', e.message); }
    return res.json({
      code: 200, msg: 'success',
      data: {
        box_id: Number(box_id),
        results: r.results,
        spent: r.spent,
        server_seed_hash: r.seed_hash,
        server_seed_revealed: r.server_seed_revealed,
      },
    });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[fair/open]', e.code || e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// GET /api/fair/verify?open_id= — 独立复算（约束 A3：事后可复算）
router.get('/verify', (req, res) => {
  try {
    const db = getDB();
    const rec = db.prepare('SELECT * FROM fair_open_record WHERE open_id = ?').get(req.query.open_id || '');
    if (!rec) return res.json({ code: 404, msg: 'open_id no existe.', data: null });
    const seed = db.prepare('SELECT * FROM fair_seed WHERE id = ?').get(rec.server_seed_id);
    const bg = db.prepare('SELECT * FROM blind_box_goods WHERE id = ?').get(rec.goods_id);
    let mx = null;
    try { mx = bg && bg.mx_meta ? JSON.parse(bg.mx_meta) : null; } catch { mx = null; }
    if (!seed || !mx) return res.json({ code: 404, msg: 'Faltan datos para la verificación', data: null });

    const ticket = fair.computeTicket({ serverSeed: seed.server_seed, clientSeed: rec.client_seed, nonce: rec.nonce });
    const items = openService.loadMxItems(db, rec.box_id);
    let expected;
    try { expected = openService.hitItem(items, ticket); } catch { expected = null; }

    return res.json({
      code: 200, msg: 'success',
      data: {
        open_id: rec.open_id,
        roll: {
          server_seed: seed.server_seed,      // retired 种子原文；active 不泄露
          seed_retired: seed.status !== 'active',
          client_seed: rec.client_seed,
          nonce: rec.nonce,
          ticket_computed: ticket,
          ticket_recorded: rec.ticket,
        },
        hit: expected ? { goods_id: expected.bg_id, goods_name: expected.goods_name, odds_bps: expected.odds_bps } : null,
        match: ticket === rec.ticket && !!expected && expected.bg_id === rec.goods_id,
      },
    });
  } catch (e) {
    console.error('[fair/verify]', e.code || e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// GET /api/fair/list — MX 主题盒列表（K01 / API-规格-B §2.1）：只列 MX 盒（id>=8001），
// EV 用 validateBoxEV 实算；异常盒剔除并记日志（公示契约兜底）
router.get('/run/:box_id', (req, res) => {
  try {
    const db = getDB();
    const st = require('../services/fair/box-run').runState(db, Number(req.params.box_id));
    return res.json({ code: 200, msg: 'success', data: st || { normal: true } });
  } catch (e) {
    console.error('[fair/run]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

router.get('/list', (req, res) => {
  try {
    const db = getDB();
    const pricing = require('../lib/pricing');
    const country = require('../lib/currency').countryFromReq(req); // E09：ctry/geo 头/geoip，缺省 MX
    const boxes = db.prepare('SELECT id, name, cover_image, price, extra_config FROM blind_box WHERE id >= 8001 AND status = 1 ORDER BY id').all();
    const data = [];
    for (const b of boxes) {
      let mx = null;
      try { mx = (JSON.parse(b.extra_config || '{}').mx) || null; } catch { mx = null; }
      if (!mx || !mx.price_cents) { console.error('[fair/list] skip no-mx box', b.id); continue; }
      const priced = pricing.applyBox(db, b.id, country, { priceCents: mx.price_cents, items: openService.loadMxItems(db, b.id) });
      if (country !== 'MX' && priced.priceCents === null) continue; // 未上架国跳过（与 no-mx 同语义）
      const items = priced.items.map((i) => ({ odds_bps: i.odds_bps, value: i.value_cents }));
      const evr = fair.validateBoxEV({ price: priced.priceCents, items });
      if (!evr.ok) { console.error('[fair/list] skip invalid box', b.id, evr.reasons.join(';')); continue; }
      data.push({
        id: b.id,
        name: b.name,
        price_cents: priced.priceCents,
        currency: require('../lib/currency').currencyForCountry(country) || 'MXN',
        cover: b.cover_image || null,
        age_affinity: mx.age_affinity || 'all', // K06 未写则默认 all（K15/K17 不依赖此字段过滤）
        ev_cents: evr.ev,
      });
    }
    return res.json({ code: 200, msg: 'success', data: { boxes: data } });
  } catch (e) {
    console.error('[fair/list]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
