// admin MX 后台第一批（任务卡 J18 / API规格 §8）
// 挂载顺序：本路由注册于 admin-crud 之前——blind_box/blind_box_goods 的 create/update
// 先过 EV 保存铁律守卫（红线 A2：EV<price 或 Σbps≠10000 → 422 拒绝），通过后 next() 交回 admin-crud 落库
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, audit } = require('../middleware/admin-auth');
const fair = require('../services/fair');
const psp = require('../services/mx-psp');
const cashoutLib = require('../lib/cashout');
const wallet = require('../lib/wallet'); // LOOP-K N05：补发走唯一资金入口
const threePL = require('../services/3pl');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const msrp = require('../lib/msrp-source'); // N47（红线 14）：估值来源形式判定与只读查询
// 具名资源绑定（N46/N47 共用）：req.params.table ← resource，再走 requirePermission + audit
const resourceAs = (resource, action) => (req, res, next) => {
  req.params.table = resource;
  return requirePermission(action)(req, res, () => audit(action)(req, res, next));
};

// ============ EV 保存铁律守卫（拦截 admin-crud 的盒子保存） ============
function boxEVSnapshots(db) {
  const boxes = db.prepare("SELECT id, name, price, extra_config FROM blind_box WHERE id >= 8001").all();
  return boxes.map((b) => {
    const mx = (() => { try { return JSON.parse(b.extra_config || '{}').mx || null; } catch { return null; } })();
    const items = db.prepare("SELECT id, goods_name, mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1").all(b.id)
      .map((r) => { try { return JSON.parse(r.mx_meta); } catch { return null; } })
      .filter(Boolean);
    return {
      box_id: b.id, name: b.name,
      price_cents: mx ? mx.price_cents : null,
      ev: fair.validateBoxEV({ price: mx ? mx.price_cents : 1, items: items.map((i) => ({ odds_bps: i.odds_bps, value: i.value_cents })) }),
      items: items.map((i) => ({ odds_bps: i.odds_bps, value: i.value_cents })),
    };
  });
}

// ============ EV 保存铁律守卫（LOOP-K N03 重写；红线 A2 / G-26 / G-28） ============
// - 五个通用写入口（create/update/batchUpdate/batchStatus 经本守卫；import/delete/batchDelete 已被表级清单挡下）
// - 盲盒槽位：同一盒的全部受影响槽位一次性合并进计算（多 id 合并校验）；新增槽位（create）按在售计
// - 盒子上架（update 带 status:1 / batchUpdate data.status:1 / batchStatus status:1）：
//   必须至少一个在售槽位、Σodds_bps=10000、期望价值 ≥ 售价，缺任一 → 422 且数据不变（N06 再追加回购后期望与回购率区间）
function mxOfRow(row) { try { return JSON.parse(row.mx_meta || '{}'); } catch { return null; } }
function boxPriceOf(db, boxId) {
  const box = db.prepare('SELECT extra_config FROM blind_box WHERE id = ?').get(boxId);
  if (!box) return null;
  try { return (JSON.parse(box.extra_config || '{}').mx || {}).price_cents || null; } catch { return null; }
}

/** 槽位「保存后」的在售项：受影响槽位（affected: Map(id -> {mx, status})）按 patch 合并，其余读库 */
function activeSlotStates(db, boxId, affected) {
  const rows = db.prepare('SELECT id, status, mx_meta FROM blind_box_goods WHERE box_id = ?').all(boxId);
  const out = [];
  for (const row of rows) {
    const aff = affected ? affected.get(row.id) : null;
    const mx = (aff && aff.mx) ? aff.mx : mxOfRow(row);
    const status = (aff && aff.status !== undefined) ? aff.status : row.status;
    if (mx && Number(status) === 1) out.push({ odds_bps: Number(mx.odds_bps) || 0, value: Number(mx.value_cents) || 0, rate_bps: slotRateBps(mx) });
  }
  return out;
}

// N06/G-28：槽位回购率——读 mx_meta.cashout_rate_bps，缺省按履约类型（cash_direct 9000）
const RATE_FALLBACK = { digital: 9200, dropship: 8500, stock: 8000 };
function slotRateBps(mx) {
  const v = Number(mx.cashout_rate_bps);
  if (Number.isInteger(v) && v >= 8000 && v <= 9200) return v;
  if (mx.special === 'cash_direct') return 9000;
  return RATE_FALLBACK[mx.fulfill_type] || 8500;
}

/** 本次请求的「目标在售状态」（仅 blind_box 上架判据用） */
function requestedBoxStatus(action, body) {
  if (action === 'batchStatus') return body.status;
  if (action === 'batchUpdate') return body.data ? body.data.status : undefined;
  return body.status;
}

function evReject(db, reasons) {
  return { code: 422, msg: `ERR_EV_BELOW_PRICE: Guardado rechazado (línea roja A2) — ${reasons.join('; ')}`, data: { box_evs: boxEVSnapshots(db).slice(0, 12) } };
}

const GUARD_TABLES = ['blind_box', 'blind_box_goods'];
const GUARD_ACTIONS = ['create', 'update', 'batchUpdate', 'batchStatus'];

// N47（红线 14 / G-14 / G-35）：goods 写入口的来源与包裹尺寸守卫（先于 admin-crud；import 走同一路由 :table/:action）
// - msrp_mx > 0 的行必须带合法来源（http(s) 链接或 nominal），缺失 422 ERR_MSRP_SOURCE_REQUIRED、形式不合法 ERR_MSRP_SOURCE_INVALID
// - msrp_mx / 重量尺寸必须是非负数；重量尺寸（weight_kg/length_cm/width_cm/height_cm）必须为正数，否则 422 ERR_BAD_PARCEL
// - 任何命中 → 整笔不写入
const PARCEL_COLS = ['weight_kg', 'length_cm', 'width_cm', 'height_cm'];
function goodsGuardObjects(action, body) {
  if (action === 'batchUpdate') return body.data ? [body.data] : [];
  if (action === 'batchStatus') return [];
  if (action === 'import') return Array.isArray(body.rows) ? body.rows : [];
  return [body];
}
router.post('/:table/:action', adminAuth, (req, res, next) => {
  const { table, action } = req.params;
  if (table === 'goods' && ['create', 'update', 'batchUpdate', 'import'].includes(action)) {
    const db = getDB();
    for (const obj of goodsGuardObjects(action, req.body || {})) {
      if (!obj || typeof obj !== 'object') continue;
      const has = (k) => Object.prototype.hasOwnProperty.call(obj, k);
      if (has('msrp_mx')) {
        const v = Number(obj.msrp_mx);
        if (!Number.isFinite(v) || v < 0) return res.json({ code: 422, msg: 'ERR_BAD_MSRP: msrp_mx debe ser un número no negativo', data: null });
      }
      for (const c of PARCEL_COLS) {
        if (has(c)) {
          const v = Number(obj[c]);
          if (!Number.isFinite(v) || v <= 0) return res.json({ code: 422, msg: `ERR_BAD_PARCEL: ${c} debe ser un número positivo`, data: null });
        }
      }
      if (has('msrp_source')) {
        if (obj.msrp_source === null) continue; // 清空允许（配合 msrp_mx=0）
        const norm = msrp.normalizeMsrpSource(obj.msrp_source);
        if (!norm) {
          return res.json({ code: 422, msg: 'ERR_MSRP_SOURCE_INVALID: la fuente del valor de referencia debe ser un enlace http(s) absoluto o la marca "nominal"', data: null });
        }
        obj.msrp_source = norm; // 归一化写回（nominal 统一小写；链接 trim）——admin-crud 落库的即归一值
      }
    }
    // 逐行「保存后」口径：本请求带 msrp_mx>0（或库里已是 >0）就必须带合法来源
    const db2 = getDB();
    for (const obj of goodsGuardObjects(action, req.body || {})) {
      if (!obj || typeof obj !== 'object') continue;
      const has = (k) => Object.prototype.hasOwnProperty.call(obj, k);
      const incomingMsrp = has('msrp_mx') ? Number(obj.msrp_mx) : null;
      const incomingSource = has('msrp_source') ? msrp.normalizeMsrpSource(obj.msrp_source) : undefined;
      const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids : (req.body && req.body.id ? [req.body.id] : []);
      if (action === 'create' || action === 'import') {
        if (incomingMsrp != null && incomingMsrp > 0 && !incomingSource) {
          return res.json({ code: 422, msg: 'ERR_MSRP_SOURCE_REQUIRED: los premios con valor de referencia deben indicar su fuente (enlace http(s) o "nominal")', data: null });
        }
        continue;
      }
      for (const id of ids) {
        const row = db2.prepare('SELECT msrp_mx FROM goods WHERE id = ?').get(id);
        if (!row) continue;
        const finalMsrp = incomingMsrp != null ? incomingMsrp : Number(row.msrp_mx) || 0;
        const finalSource = incomingSource !== undefined ? incomingSource : null;
        if (finalMsrp > 0 && !finalSource) {
          return res.json({ code: 422, msg: 'ERR_MSRP_SOURCE_REQUIRED: los premios con valor de referencia deben indicar su fuente (enlace http(s) o "nominal")', data: null });
        }
      }
    }
    return next();
  }
  if (!GUARD_TABLES.includes(table) || !GUARD_ACTIONS.includes(action)) return next();
  const db = getDB();
  const body = req.body || {};
  // batch 形态：{ids:[], data:{}}；单行形态：{id, ...fields}
  const ids = Array.isArray(body.ids) ? body.ids : (body.id ? [body.id] : []);
  const patch = (body.data && Array.isArray(body.ids)) ? body.data : body;

  // 新建盒子放行（G-26：新建的一律是下架状态，create 里强制写 status=0，不可能在售）
  if (table === 'blind_box' && action === 'create') return next();

  if (table === 'blind_box') {
    const turningOn = Number(requestedBoxStatus(action, body)) === 1;
    for (const id of ids) {
      const row = db.prepare('SELECT id, extra_config, status FROM blind_box WHERE id = ?').get(id);
      if (!row) continue;
      const cfg = body.extra_config || row.extra_config;
      const price = (() => { try { return (JSON.parse(cfg || '{}').mx || {}).price_cents || null; } catch { return null; } })();
      const items = activeSlotStates(db, id, null);
      const rateBad = items.find((it) => it.rate_bps < 8000 || it.rate_bps > 9200);
      if (rateBad) return res.json({ code: 422, msg: 'ERR_RATE_OUT_OF_RANGE: la tasa de reciclaje del slot debe ser 8000..9200 bps (N06/G-28)', data: null });
      if (turningOn) {
        // 上架判据（G-26）：至少一个在售槽位 + Σodds_bps=10000 + EV≥price
        if (!price || items.length === 0) {
          return res.json(evReject(db, [`Criterios de publicación no cumplidos: ${!price ? 'falta mx.price_cents' : ''}${!price && items.length === 0 ? '; ' : ''}${items.length === 0 ? 'sin slots en venta' : ''}`]));
        }
        // N47 追加①（红线 14/G-14）：全部在售槽位的奖品必须有合法来源（槽位 → 奖品按 mx_meta.goods_id，取法同 open-service：status=1 且 mx_meta 非空）
        const onSaleSlots = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1 AND mx_meta IS NOT NULL').all(id)
          .map((r) => ({ id: r.id, mx: mxOfRow(r) }))
          .filter((s) => s.mx && s.mx.goods_id != null);
        const goodsIds = onSaleSlots.map((s) => Number(s.mx.goods_id));
        const srcMap = msrp.sourcesForGoods(db, goodsIds);
        const missingSrc = onSaleSlots.filter((s) => { const g = srcMap.get(Number(s.mx.goods_id)); return !g || !g.source; });
        if (missingSrc.length) {
          return res.json({ code: 422, msg: `ERR_MSRP_SOURCE_REQUIRED: estos premios no tienen fuente de valor: ${missingSrc.map((s) => s.mx.goods_id).join(', ')}`, data: null });
        }
        // N47 追加②：每个在售槽位的 mx_meta.value_cents 必须等于它引用 goods 行的 msrp_mx（底账一致）
        const mism = onSaleSlots.filter((s) => { const g = srcMap.get(Number(s.mx.goods_id)); return !g || Number(s.mx.value_cents) !== Number(g.msrp_mx); });
        if (mism.length) {
          return res.json({ code: 422, msg: `ERR_MSRP_MISMATCH: el valor del slot no coincide con el valor de referencia del premio (slots: ${mism.map((s) => s.id).join(', ')})`, data: null });
        }
        const r = fair.validateBoxEV({ price, items });
        if (!r.ok) return res.json(evReject(db, r.reasons));
        const rc = fair.validateRecycleEV({ price, items: items.map((it) => ({ odds_bps: it.odds_bps, value_cents: it.value, cashout_rate_bps: it.rate_bps })) });
        if (!rc.ok) return res.json(evReject(db, rc.reasons)); // N06/G-28(2)：回购后期望 ≤ 售价×95%
      } else if (price && items.length > 0) {
        // 非上架写：仍强制 Σ/EV 下限 + 回购后期望（数据不变）
        const r = fair.validateBoxEV({ price, items });
        if (!r.ok) return res.json(evReject(db, r.reasons));
        const rc = fair.validateRecycleEV({ price, items: items.map((it) => ({ odds_bps: it.odds_bps, value_cents: it.value, cashout_rate_bps: it.rate_bps })) });
        if (!rc.ok) return res.json(evReject(db, rc.reasons));
      }
    }
    return next();
  }

  // blind_box_goods：受影响槽位按盒分组合并校验（多 id 一次算清，不留「逐个都过、合并才坏」的缝）
  const byBox = new Map(); // boxId -> Map(id -> {mx, status})
  for (const id of ids) {
    const row = db.prepare('SELECT id, box_id, status, mx_meta FROM blind_box_goods WHERE id = ?').get(id);
    if (!row) continue;
    if (!byBox.has(row.box_id)) byBox.set(row.box_id, new Map());
    const mx = patch && patch.mx_meta ? (() => { try { return JSON.parse(patch.mx_meta); } catch { return mxOfRow(row); } })() : mxOfRow(row);
    const status = (action === 'batchStatus') ? patch.status : (patch && patch.status !== undefined ? patch.status : undefined);
    byBox.get(row.box_id).set(row.id, { mx, status });
  }
  // create：新增槽位按在售计（口径与 update 相同）
  let newSlot = null;
  if (action === 'create') {
    const boxId = body.box_id;
    if (boxId) {
      const mx = body.mx_meta ? (() => { try { return JSON.parse(body.mx_meta); } catch { return null; } })() : null;
      newSlot = (mx && Number(body.status === undefined ? 1 : body.status) === 1)
        ? { odds_bps: Number(mx.odds_bps) || 0, value: Number(mx.value_cents) || 0, rate_bps: slotRateBps(mx) }
        : null;
      if (!byBox.has(boxId)) byBox.set(boxId, new Map());
      byBox.get(boxId).set('new', { mx, status: 1 });
    }
  }
  for (const [boxId, affected] of byBox) {
    const price = boxPriceOf(db, boxId);
    const items = activeSlotStates(db, boxId, affected);
    if (newSlot) items.push(newSlot); // create 的新槽位不在 DB 里，单独并入
    if (!price || items.length === 0) continue; // 无盒价或无在售槽位的盒子不强制（上架时在 blind_box 分支拦）
    const rateBad = items.find((it) => (it.rate_bps < 8000 || it.rate_bps > 9200));
    if (rateBad) return res.json({ code: 422, msg: 'ERR_RATE_OUT_OF_RANGE: la tasa de reciclaje del slot debe ser 8000..9200 bps (N06/G-28)', data: null });
    const r = fair.validateBoxEV({ price, items });
    if (!r.ok) return res.json(evReject(db, r.reasons));
    const rcG = fair.validateRecycleEV({ price, items: items.map((it) => ({ odds_bps: it.odds_bps, value_cents: it.value, cashout_rate_bps: it.rate_bps })) });
    if (!rcG.ok) return res.json(evReject(db, rcG.reasons)); // N06/G-28(2)
  }
  return next();
});

// ============ /admin/mxpsp/channels 通道配置 ============
const CHANNELS_KEY = 'mx_channels';

router.get('/mxpsp/channels/list', adminAuth, resourceAs('mx_channel', 'list'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(CHANNELS_KEY);
  let channels;
  try { channels = row ? JSON.parse(row.value) : null; } catch { channels = null; }
  if (!channels) {
    channels = Object.entries(psp.CHANNELS).map(([name, def]) => ({ channel: name, enabled: true, min_mx: def.min, max_mx: def.max || null, deposit_only: name === 'oxxo' }));
  }
  return res.json({ code: 200, msg: 'success', data: { channels } });
});

router.post('/mxpsp/channels/update', adminAuth, resourceAs('mx_channel', 'update'), (req, res) => {
  const db = getDB();
  const { channels } = req.body || {};
  if (!Array.isArray(channels)) return res.json({ code: 400, msg: 'El arreglo channels es obligatorio.', data: null });
  for (const c of channels) {
    if (!psp.CHANNELS[c.channel]) return res.json({ code: 400, msg: `Canal desconocido: ${c.channel}`, data: null });
    if (c.max_mx && c.max_mx < psp.CHANNELS[c.channel].max) return res.json({ code: 422, msg: `${c.channel}: el límite no puede quedar por debajo de la línea roja MX$${psp.CHANNELS[c.channel].max / 100}`, data: null });
  }
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(CHANNELS_KEY, JSON.stringify(channels));
  return res.json({ code: 200, msg: 'success', data: { channels } });
});

// ============ /admin/recycle/rates 回收率表（变更留痕） ============
const RATES_KEY = 'recycle_rates';

// ============ /admin/mx/service_config 客服配置（LOOP-K N25 / G-56）：WhatsApp 号码读取与保存 ============
const SERVICE_CONFIG_KEY = 'service_config';

function normalizeWhatsAppDigits(raw) {
  const digits = String(raw || '').replace(/[\s\-()+]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (/^52\d{10}$/.test(digits)) return '521' + digits.slice(2); // 统一为 52 + 1 + 10 位（wa.me 墨西哥移动号标准形；任务卡验收 4(a) 样例 5215512345678）
  if (/^\d{10}$/.test(digits)) return '521' + digits;
  return null;
}

router.get('/mx/service_config', adminAuth, resourceAs('service_config', 'list'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT value FROM sys_config WHERE key = ?').get(SERVICE_CONFIG_KEY);
  let cfg = {};
  try { cfg = row ? JSON.parse(row.value || '{}') : {}; } catch { cfg = {}; }
  return res.json({ code: 200, msg: 'success', data: { config: cfg, whatsapp: cfg.whatsapp || '' } });
});

router.post('/mx/service_config', adminAuth, resourceAs('service_config', 'update'), (req, res) => {
  const db = getDB();
  const { whatsapp, support_url, work_time, message } = req.body || {};
  const row = db.prepare('SELECT value FROM sys_config WHERE key = ?').get(SERVICE_CONFIG_KEY);
  let cfg = {};
  try { cfg = row ? JSON.parse(row.value || '{}') : {}; } catch { cfg = {}; }
  // L51（G-86）：whatsapp 与扩展字段按「提供了才校验/保存」——两者可独立维护
  const touchedWa = whatsapp !== undefined;
  const touchedExt = support_url !== undefined || work_time !== undefined || message !== undefined;
  if (!touchedWa && !touchedExt) return res.json({ code: 400, msg: 'Nada que guardar: whatsapp / support_url / work_time / message.', data: null });
  if (touchedWa) {
    if (String(whatsapp).trim() === '') {
      delete cfg.whatsapp; // 清空 = 取消配置
    } else {
      const digits = normalizeWhatsAppDigits(whatsapp);
      if (!digits) return res.json({ code: 422, msg: 'ERR_BAD_WHATSAPP: el número debe tener 10 dígitos (o 52 + 10 dígitos)', data: null });
      cfg.whatsapp = digits; // 10 位本地号补成 52 + 10 位
    }
  }
  // L51（G-86）：客服 URL 仅 http(s)——javascript:/data:/ftp:/相对串一律 422 ERR_BAD_SUPPORT_URL
  if (support_url !== undefined) {
    const u = String(support_url).trim();
    if (u === '') {
      delete cfg.support_url;
    } else {
      let parsed = null;
      try { parsed = new URL(u); } catch { parsed = null; }
      if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
        return res.json({ code: 422, msg: 'ERR_BAD_SUPPORT_URL: solo se permite URL http(s)', data: null });
      }
      cfg.support_url = u;
    }
  }
  if (work_time !== undefined) {
    const w = String(work_time).trim();
    if (w) cfg.work_time = w.slice(0, 120); else delete cfg.work_time;
  }
  if (message !== undefined) {
    const m = String(message).trim();
    if (m) cfg.message = m.slice(0, 500); else delete cfg.message;
  }
  db.prepare(`INSERT INTO sys_config (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(SERVICE_CONFIG_KEY, JSON.stringify(cfg));
  return res.json({ code: 200, msg: 'success', data: { whatsapp: cfg.whatsapp || '', support_url: cfg.support_url || '', work_time: cfg.work_time || '', message: cfg.message || '' } });
});

// ============ /admin/mx/self_exclusion 自助排除名单（LOOP-K N24 / G-55；只读，后台不提供解除） ============
router.get('/mx/self_exclusion/list', adminAuth, resourceAs('self_exclusion', 'list'), (req, res) => {
  const db = getDB();
  const excludedNow = require('../lib/self-exclusion');
  const rows = db.prepare("SELECT id, mobile, nickname, self_excluded_at, self_excluded_until FROM member WHERE self_excluded_at IS NOT NULL ORDER BY self_excluded_at DESC LIMIT 500").all();
  const list = rows.map((r) => ({
    id: r.id,
    mobile: r.mobile,
    nickname: r.nickname,
    self_excluded_at: r.self_excluded_until ? r.self_excluded_until : r.self_excluded_at,
    self_excluded_until: r.self_excluded_until,
    permanent: !r.self_excluded_until,
    active: excludedNow.isSelfExcluded(r),
  }));
  return res.json({ code: 200, msg: 'success', data: { list } });
});

router.get('/recycle/rates/list', adminAuth, resourceAs('recycle_rate', 'list'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(RATES_KEY);
  let rates;
  try { rates = row ? JSON.parse(row.value) : null; } catch { rates = null; }
  if (!rates) rates = { digital: 9200, dropship: 8500, stock: 8000, cash_direct: 9000 }; // N06/G-28：现金直出缺省 9000
  return res.json({ code: 200, msg: 'success', data: { rates } });
});

router.post('/recycle/rates/update', adminAuth, resourceAs('recycle_rate', 'update'), (req, res) => {
  const db = getDB();
  const { rates } = req.body || {};
  if (!rates || typeof rates !== 'object') return res.json({ code: 400, msg: 'rates es obligatorio.', data: null });
  for (const [k, v] of Object.entries(rates)) {
    if (!Number.isInteger(v) || v < 8000 || v > 9200) return res.json({ code: 422, msg: `${k}: la tasa de reciclaje debe ser 8000..9200 bps (línea roja N06/G-28)`, data: null });
  }
  const before = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(RATES_KEY);
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(RATES_KEY, JSON.stringify(rates));
  return res.json({ code: 200, msg: 'success', data: { rates, before: before ? before.value : null } });
});

// 刷新：把全局费率刷进全部 MX 商品 mx_meta.cashout_rate_bps（recycle.js 读取优先级：mx_meta > 全局）
router.post('/recycle/rates/refresh', adminAuth, resourceAs('recycle_rate', 'update'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(RATES_KEY);
  if (!row) return res.json({ code: 400, msg: 'Guarda rates primero.', data: null });
  const rates = JSON.parse(row.value);
  const bgs = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE mx_meta IS NOT NULL').all();
  let updated = 0;
  const tx = db.transaction(() => {
    for (const bg of bgs) {
      let mx; try { mx = JSON.parse(bg.mx_meta); } catch { continue; }
      const key = mx.special === 'cash_direct' ? 'cash_direct' : (mx.fulfill_type || 'dropship');
      if (rates[key] && mx.cashout_rate_bps !== rates[key]) {
        mx.cashout_rate_bps = rates[key];
        db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?').run(JSON.stringify(mx), bg.id);
        updated++;
      }
    }
  });
  tx();
  return res.json({ code: 200, msg: 'success', data: { refreshed: updated } });
});

// ============ /admin/fair/audit EV 实时报告 ============
router.get('/fair/audit', adminAuth, resourceAs('boxmeta', 'list'), (req, res) => {
  const db = getDB();
  const rows = boxEVSnapshots(db).map((b) => ({
    box_id: b.box_id,
    name: b.name,
    price_mx: b.price_cents,
    ev_mx: b.ev.ev,
    delta: b.price_cents ? b.ev.ev - b.price_cents : null,
    sum_bps: b.ev.sumBps,
    verdict: b.ev.ok ? 'PASS' : `FAIL(${b.ev.reasons.join(';')})`,
  }));
  return res.json({ code: 200, msg: 'success', data: { boxes: rows } });
});

// ============ 国别运营配置（E15 / LOOP-E） ============
// GET/POST /admin/region/config：region_policy（开放/维护名单）+ cashout_country（按国 fee/min 覆盖）
// BR/AR 永不可开（服务端硬校验，同 region-policy 端点兜底——LOOP-E 红线 5）
const REGION_HARD_BLOCKED_E15 = ['BR', 'AR'];
router.get('/region/config', adminAuth, resourceAs('region_config', 'list'), (req, res) => {
  const db = getDB();
  const rp = db.prepare("SELECT value FROM track_settings WHERE key = 'region_policy'").get();
  const cc = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get();
  let regionPolicy = { maintenance: [], open: ['MX'] };
  let cashoutCountry = {};
  try { if (rp) regionPolicy = { ...regionPolicy, ...JSON.parse(rp.value) }; } catch { /* 默认 */ }
  try { if (cc) cashoutCountry = JSON.parse(cc.value); } catch { /* 默认 */ }
  // N47：每国的「当前有效值」（effectivePolicy：基础策略 + 覆盖）与是否被运营覆盖
  const ccLib = require('../lib/cashout-country');
  const effective = {};
  for (const [code, base] of Object.entries(ccLib.POLICIES)) {
    const eff = ccLib.effectivePolicy(db, code);
    effective[code] = { currency: base.currency, fee: eff.fee, min: eff.min, overridden: !!(cashoutCountry[code] && (Number(cashoutCountry[code].fee) !== Number(base.fee) || Number(cashoutCountry[code].min) !== Number(base.min))) };
  }
  return res.json({ code: 200, msg: 'success', data: { region_policy: regionPolicy, cashout_country: cashoutCountry, effective, hard_blocked: REGION_HARD_BLOCKED_E15, channels: require('../services/psp-gateway').CHANNELS_BY_COUNTRY } });
});

router.post('/region/config', adminAuth, resourceAs('region_config', 'update'), (req, res) => {
  const db = getDB();
  const { region_policy, cashout_country } = req.body || {};
  if (region_policy) {
    const open = (region_policy.open || []).map((c) => String(c).toUpperCase());
    const bad = open.filter((c) => REGION_HARD_BLOCKED_E15.includes(c));
    if (bad.length) return res.json({ code: 422, msg: `ERR_REGION_HARD_BLOCKED: ${bad.join(',')} no puede habilitarse (línea roja)`, data: null });
    const clean = {
      maintenance: (region_policy.maintenance || []).map((c) => String(c).toUpperCase()),
      open: open.filter((c) => /^[A-Z]{2}$/.test(c)),
    };
    db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('region_policy', ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(clean));
  }
  if (cashout_country && typeof cashout_country === 'object') {
    // N47：只写运营改过的国家（前端只提交被编辑的国家）；fee/min 必须是非负整数
    const clean = {};
    for (const [k, v] of Object.entries(cashout_country)) {
      const kk = String(k).toUpperCase();
      if (!/^[A-Z]{2}$/.test(kk)) continue;
      const fee = Number(v.fee); const min = Number(v.min);
      if (!Number.isInteger(fee) || fee < 0 || !Number.isInteger(min) || min < 0) {
        return res.json({ code: 422, msg: `ERR_BAD_COUNTRY_POLICY: ${kk} fee/min deben ser enteros no negativos`, data: null });
      }
      clean[kk] = { fee, min };
    }
    const cur = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get();
    let merged = {};
    try { if (cur) merged = JSON.parse(cur.value) || {}; } catch { merged = {}; }
    merged = { ...merged, ...clean };
    db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('cashout_country', ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(merged));
  }
  const rp = db.prepare("SELECT value FROM track_settings WHERE key = 'region_policy'").get();
  const cco = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout_country'").get();
  return res.json({ code: 200, msg: 'success', data: { region_policy: rp && JSON.parse(rp.value), cashout_country: cco && JSON.parse(cco.value) } });
});

// ============ N47 系统参数（G-80/G-82；运费 / 出金参数 / 横幅比例） ============
// 运费：读写 track_settings.shipping_mx（复用 shipping-mx.js 导出的 mxConfig，不另抄缺省值）
router.get('/settings/shipping', adminAuth, resourceAs('shipping_setting', 'list'), (req, res) => {
  const cfg = require('./shipping-mx').mxConfig(getDB());
  return res.json({ code: 200, msg: 'success', data: cfg });
});
router.post('/settings/shipping', adminAuth, resourceAs('shipping_setting', 'update'), (req, res) => {
  const db = getDB();
  const cur = require('./shipping-mx').mxConfig(db);
  const next = { ...cur };
  for (const k of ['free_threshold_cents', 'freight_cents']) {
    if (req.body && req.body[k] !== undefined) {
      const v = Number(req.body[k]);
      if (!Number.isInteger(v) || v < 0) return res.json({ code: 422, msg: `ERR_BAD_SHIPPING: ${k} debe ser un entero no negativo (centavos)`, data: null });
      next[k] = v;
    }
  }
  for (const k of ['eta_days_min', 'eta_days_max']) {
    if (req.body && req.body[k] !== undefined) {
      const v = Number(req.body[k]);
      if (!Number.isInteger(v) || v < 0) return res.json({ code: 422, msg: `ERR_BAD_SHIPPING: ${k} debe ser un entero no negativo (días)`, data: null });
      next[k] = v;
    }
  }
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('shipping_mx', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(next));
  return res.json({ code: 200, msg: 'success', data: next });
});

// 出金参数：fee/min/kyc 阈值/clabe 校验位开关——经 cashoutLib.getSettings/setSettings，不另起第二份配置
router.get('/settings/cashout', adminAuth, resourceAs('cashout_setting', 'list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: cashoutLib.getSettings(getDB()) });
});
router.post('/settings/cashout', adminAuth, resourceAs('cashout_setting', 'update'), (req, res) => {
  const db = getDB();
  const patch = {};
  for (const k of ['fee_cents', 'min_cents']) {
    if (req.body && req.body[k] !== undefined) {
      const v = Number(req.body[k]);
      if (!Number.isInteger(v) || v < 0) return res.json({ code: 422, msg: `ERR_BAD_CASHOUT: ${k} debe ser un entero no negativo (centavos)`, data: null });
      patch[k] = v;
    }
  }
  if (req.body && req.body.kyc_threshold_cents !== undefined) {
    const v = Number(req.body.kyc_threshold_cents);
    // 红线 8：身份验证阈值不得高于 MX$2,000（200000 分）
    if (!Number.isInteger(v) || v < 0 || v > 200000) return res.json({ code: 422, msg: 'ERR_BAD_KYC_THRESHOLD: kyc_threshold_cents debe ser 0..200000 (MX$2,000, línea roja 8)', data: null });
    patch.kyc_threshold_cents = v;
  }
  if (req.body && req.body.clabe_check_digit !== undefined) patch.clabe_check_digit = !!req.body.clabe_check_digit;
  const next = cashoutLib.setSettings(db, patch);
  return res.json({ code: 200, msg: 'success', data: next });
});

// 横幅比例：sys_config.banner_ratio（N38 的键；合法形如 "16 / 9"；缺省 16 / 9）
const BANNER_RATIO_RE = /^([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})$/;
router.get('/settings/banner_ratio', adminAuth, resourceAs('banner_setting', 'list'), (req, res) => {
  const db = getDB();
  let ratio = '16 / 9';
  try {
    const row = db.prepare("SELECT value FROM sys_config WHERE key = 'banner_ratio'").get();
    if (row && typeof row.value === 'string' && BANNER_RATIO_RE.test(row.value.trim())) ratio = row.value.trim();
  } catch { /* sys_config 表可能不存在 */ }
  return res.json({ code: 200, msg: 'success', data: { ratio } });
});
router.post('/settings/banner_ratio', adminAuth, resourceAs('banner_setting', 'update'), (req, res) => {
  const db = getDB();
  const raw = String((req.body || {}).ratio || '').trim();
  if (!BANNER_RATIO_RE.test(raw)) return res.json({ code: 422, msg: 'ERR_BAD_RATIO: el formato debe ser "ancho / alto" (p. ej. "16 / 9")', data: null });
  const clean = raw.replace(/\s+/g, ' ');
  db.prepare(`INSERT INTO sys_config (key, value) VALUES ('banner_ratio', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(clean);
  return res.json({ code: 200, msg: 'success', data: { ratio: clean } });
});

// ============ 商品 mx_meta 编辑（H03 / LOOP-G） ============
// H04：7 日趋势（充值/注册/开盒三序列；adminAuth）——N50：充值序列从钱包流水按来源汇总（只含 MXN 会员的 deposit 入账，
// 另出 deposits_by_currency 分列）；日界为墨西哥城当日（UTC-6）：库里 created_at 是 UTC 串，城日 [d 06:00, d+1 06:00)
router.get('/stats/daily', adminAuth, resourceAs('dashboard', 'list'), (req, res) => {
  const days = Math.min(30, Math.max(1, Number(req.query.days) || 7));
  const db = getDB();
  const dayList = [];
  for (let i = days - 1; i >= 0; i--) dayList.push(new Date(Date.now() - 6 * 3600 * 1000 - i * 86400000).toISOString().slice(0, 10));
  const mxRange = (d) => {
    const start = d + ' 06:00:00';
    const nextDay = new Date(new Date(d + 'T06:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
    return [start, nextDay + ' 06:00:00'];
  };
  const deposits = {}; const depositsByCurrency = {}; const registers = {}; const opens = {};
  for (const d of dayList) {
    const [s, e] = mxRange(d);
    const rows = db.prepare(`
      SELECT COALESCE(m.currency_code, 'MXN') AS currency,
        SUM(CASE WHEN l.direction = 'credit' THEN l.amount_cents ELSE 0 END) AS total
      FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
      WHERE l.source = 'deposit' AND l.created_at >= ? AND l.created_at < ?
      GROUP BY m.currency_code`).all(s, e);
    let mxnOnly = 0; const byCur = {};
    for (const r of rows) { byCur[r.currency] = r.total || 0; if (r.currency === 'MXN') mxnOnly = r.total || 0; }
    deposits[d] = mxnOnly;
    depositsByCurrency[d] = byCur;
    registers[d] = db.prepare('SELECT count(*) c FROM member WHERE created_at >= ? AND created_at < ?').get(s, e).c;
    opens[d] = db.prepare('SELECT count(*) c FROM fair_open_record WHERE created_at >= ? AND created_at < ?').get(s, e).c;
  }
  return res.json({ code: 200, msg: 'success', data: { days: dayList, deposits, deposits_by_currency: depositsByCurrency, registers, opens } });
});

router.get('/boxes_lite', adminAuth, resourceAs('boxmeta', 'list'), (req, res) => {
  const boxes = getDB().prepare('SELECT id, name FROM blind_box WHERE id >= 8001 AND status = 1 ORDER BY id').all();
  return res.json({ code: 200, msg: 'success', data: { boxes } });
});

// GET /admin/boxmeta/:boxId：盒+品列表（解析 mx_meta）+ EV 快照
// POST /admin/boxmeta/:boxId：批量保存——服务端守卫 Σodds=10000、EV≥price 本国币、非负整数（红线：运营可改不可改坏）
router.get('/boxmeta/:boxId', adminAuth, resourceAs('boxmeta', 'list'), (req, res) => {
  const db = getDB();
  const boxId = Number(req.params.boxId);
  const box = db.prepare('SELECT id, name, price, extra_config, status FROM blind_box WHERE id = ?').get(boxId);
  if (!box) return res.json({ code: 404, msg: 'Caja no encontrada', data: null });
  let mx = {};
  try { mx = JSON.parse(box.extra_config || '{}').mx || {}; } catch { mx = {}; }
  const price = mx.price_cents || Math.round((box.price || 0) * 100);
  const items = db.prepare('SELECT id, goods_name, goods_level, status, mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1 AND mx_meta IS NOT NULL').all(boxId)
    .map((r) => { try { return { bg_id: r.id, goods_name: r.goods_name, goods_level: r.goods_level, status: r.status, mx: JSON.parse(r.mx_meta) }; } catch { return null; } })
    .filter(Boolean);
  const fair = require('../services/fair');
  const evr = fair.validateBoxEV({ price, items: items.map((i) => ({ odds_bps: i.mx.odds_bps || 0, value: i.mx.value_cents || 0 })) });
  return res.json({ code: 200, msg: 'success', data: { box_id: boxId, name: box.name, price_cents: price, items, ev: evr } });
});

router.post('/boxmeta/:boxId', adminAuth, resourceAs('boxmeta', 'update'), (req, res) => {
  const db = getDB();
  const boxId = Number(req.params.boxId);
  const { price_cents, items } = req.body || {};
  const box = db.prepare('SELECT id, price, extra_config FROM blind_box WHERE id = ?').get(boxId);
  if (!box) return res.json({ code: 404, msg: 'Caja no encontrada', data: null });
  if (!Number.isInteger(price_cents) || price_cents <= 0) return res.json({ code: 422, msg: 'ERR_BAD_PRICE: price_cents debe ser un entero positivo', data: null });
  if (!Array.isArray(items) || !items.length) return res.json({ code: 422, msg: 'ERR_BAD_ITEMS: items es obligatorio', data: null });
  for (const it of items) {
    if (!Number.isInteger(it.bg_id)) return res.json({ code: 422, msg: 'ERR_BAD_ITEM: bg_id no válido', data: null });
    for (const k of ['odds_bps', 'value_cents', 'cashout_rate_bps']) {
      if (it[k] !== undefined && (!Number.isInteger(it[k]) || it[k] < 0)) return res.json({ code: 422, msg: `ERR_BAD_${k}: debe ser un entero no negativo`, data: null });
    }
    if (it.fulfill_type && !['digital', 'stock', 'dropship'].includes(it.fulfill_type)) return res.json({ code: 422, msg: 'ERR_BAD_FULFILL: fulfill_type no válido', data: null });
  }
  // EV 守卫（红线：Σodds=10000、EV≥price 本国币口径——复用 fair 内核同款）
  const fair = require('../services/fair');
  // N06/G-28：每个槽位的回购率须在 8000..9200（显式传入的才校验区间；缺省由履约类型补）
  for (const it of items) {
    const v = it.cashout_rate_bps;
    if (v !== undefined && (!Number.isInteger(v) || v < 8000 || v > 9200)) {
      return res.json({ code: 422, msg: 'ERR_RATE_OUT_OF_RANGE: cashout_rate_bps debe ser 8000..9200 bps (N06/G-28)', data: null });
    }
  }
  const evr = fair.validateBoxEV({ price: price_cents, items: items.map((i) => ({ odds_bps: it0(i, 'odds_bps'), value: it0(i, 'value_cents') })) });
  function it0(o, k) { return Number(o[k]) || 0; }
  if (!evr.ok) return res.json({ code: 422, msg: 'ERR_EV_INVALID: ' + evr.reasons.join('; '), data: null });
  // N06/G-28(2)：回购后期望 ≤ 售价×95%（缺省费率按槽位现有 mx_meta 的履约类型）
  const rcItems = items.map((i) => {
    const cur = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(i.bg_id);
    let mx = {}; try { mx = JSON.parse((cur && cur.mx_meta) || '{}'); } catch { mx = {}; }
    const merged = { ...mx, ...i };
    return { odds_bps: it0(i, 'odds_bps'), value_cents: it0(i, 'value_cents'), cashout_rate_bps: slotRateBps(merged) };
  });
  const rc = fair.validateRecycleEV({ price: price_cents, items: rcItems });
  if (!rc.ok) return res.json({ code: 422, msg: 'ERR_RECYCLE_EV_OVER_CAP: ' + rc.reasons.join('; '), data: { recycle_ev: rc.recycle_ev, cap: rc.cap } });
  // 落库：extra_config.mx.price_cents + 各品 mx_meta（保留其他 mx 键合并写入）
  const tx = db.transaction(() => {
    let cfg = {};
    try { cfg = JSON.parse(box.extra_config || '{}'); } catch { cfg = {}; }
    cfg.mx = { ...(cfg.mx || {}), price_cents };
    db.prepare("UPDATE blind_box SET extra_config = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(cfg), boxId);
    const upd = db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?');
    for (const it of items) {
      const cur = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(it.bg_id);
      if (!cur) continue;
      let mx = {};
      try { mx = JSON.parse(cur.mx_meta || '{}'); } catch { mx = {}; }
      mx = { ...mx };
      if (it.odds_bps !== undefined) mx.odds_bps = it.odds_bps;
      if (it.value_cents !== undefined) mx.value_cents = it.value_cents;
      if (it.cashout_rate_bps !== undefined) mx.cashout_rate_bps = it.cashout_rate_bps;
      if (it.fulfill_type !== undefined) mx.fulfill_type = it.fulfill_type;
      upd.run(JSON.stringify(mx), it.bg_id);
    }
  });
  tx();
  const evAfter = fair.validateBoxEV({ price: price_cents, items: items.map((i) => ({ odds_bps: Number(i.odds_bps) || 0, value: Number(i.value_cents) || 0 })) });
  return res.json({ code: 200, msg: 'success', data: { saved: true, ev: evAfter } });
});

// ============ banner 管理（H02） ============
router.get('/banners', adminAuth, resourceAs('banner', 'list'), (req, res) => {
  const db = getDB();
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'banner_config'").get();
  let banners = [];
  try { if (row) banners = JSON.parse(row.value) || []; } catch { banners = []; }
  // N38（G-74）：当前轮播比例随配置返回（sys_config.banner_ratio，形如 "16 / 9"）；
  // 键缺失、非字符串、不合法或读表失败一律回落 16 / 9，不得抛错（夹具库可能没有 sys_config 表）
  let ratio = '16 / 9';
  try {
    const cfg = db.prepare("SELECT value FROM sys_config WHERE key = 'banner_ratio'").get();
    if (cfg && typeof cfg.value === 'string' && /^\s*([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})\s*$/.test(cfg.value)) ratio = cfg.value.trim();
  } catch { /* sys_config 表不存在：保持缺省 */ }
  return res.json({ code: 200, msg: 'success', data: { banners, ratio } });
});

router.post('/banners', adminAuth, resourceAs('banner', 'update'), (req, res) => {
  const db = getDB();
  const { banners, confirm } = req.body || {};
  if (!Array.isArray(banners)) return res.json({ code: 400, msg: 'El arreglo banners es obligatorio.', data: null });
  // L53（G-88）：防脚本/误操作覆盖运营内容——整批清空需显式 confirm=true
  if (!banners.length) {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'banner_config'").get();
    let existing = [];
    try { if (row) existing = JSON.parse(row.value) || []; } catch { existing = []; }
    if (existing.length && confirm !== true) {
      return res.json({ code: 422, msg: 'ERR_BANNER_WIPE_NEEDS_CONFIRM: el borrado total requiere confirm=true', data: null });
    }
  }
  const clean = banners.filter((b) => b && typeof b.url === 'string' && b.url).map((b, i) => ({
    id: Number(b.id) || i + 1,
    url: String(b.url).slice(0, 500),
    link: String(b.link || '').slice(0, 500),
    sort: Number(b.sort) || i + 1,
    enabled: b.enabled === undefined ? 1 : (b.enabled ? 1 : 0), // L53：启停（缺省启用——既有行为）
    ...(b.start_at ? { start_at: String(b.start_at).slice(0, 40) } : {}),
    ...(b.end_at ? { end_at: String(b.end_at).slice(0, 40) } : {}),
  }));
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('banner_config', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify(clean));
  return res.json({ code: 200, msg: 'success', data: { banners: clean } });
});

// L53（G-88）：轮播比例独立写口（N38 读侧已有；写侧此前只能改库）——形如 "16 / 9"，非法 422
router.post('/banners/ratio', adminAuth, resourceAs('banner', 'update'), (req, res) => {
  const db = getDB();
  const raw = String((req.body || {}).ratio || '').trim();
  if (!/^[1-9]\d{0,3}\s*\/\s*[1-9]\d{0,3}$/.test(raw)) {
    return res.json({ code: 422, msg: 'ERR_BAD_RATIO: formato esperado "ancho / alto", p. ej. "16 / 9"', data: null });
  }
  db.prepare(`INSERT INTO sys_config (key, value) VALUES ('banner_ratio', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(raw);
  return res.json({ code: 200, msg: 'success', data: { ratio: raw } });
});

router.post('/cashout/:cashout_id/retry', adminAuth, resourceAs('cashout', 'update'), async (req, res) => {
  const db = getDB();
  const { cashout_id } = req.params;
  try {
    const row = db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(cashout_id);
    if (!row) return res.json({ code: 404, msg: 'cashout no encontrada', data: null });
    if (row.status !== 'approved') return res.json({ code: 422, msg: `ERR_RETRY_NEEDS_APPROVED: status=${row.status} — solo se puede reintentar una orden approved`, data: null });
    if (!['failed', 'retryable'].includes(row.provider_status || '')) {
      return res.json({ code: 422, msg: `ERR_RETRY_NOT_FAILED: provider_status=${row.provider_status || 'null'} — solo failed/retryable pueden reintentarse`, data: null });
    }
    const result = await require('../services/payout').real.payout(db, row); // 锁/幂等键/上限在 L28 实现
    return res.json({ code: 200, msg: 'success', data: { spei_ref: result.spei_ref, provider_status: row.provider_status } });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[admin/cashout/retry]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// ============ L44 AML 风险人工解除 ============
router.post('/cashout/:cashout_id/aml_resolve', adminAuth, (req, res) => {
  const db = getDB();
  console.error('[DBG-srv] body:', JSON.stringify(req.body || null));
  const aml = require('../config/aml');
  try {
    const ok = aml.resolveRisk(db, req.params.cashout_id, req.admin && req.admin.id, (req.body || {}).note);
    if (!ok) return res.json({ code: 404, msg: 'ERR_RISK_NOT_FOUND: No hay riesgo sin resolver para esta orden', data: null });
    return res.json({ code: 200, msg: 'Riesgo resuelto', data: { cashout_id: req.params.cashout_id } });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    throw e;
  }
});

// ============ admin cashout 审核动作（J17 状态机对接；D-J2 两步版） ============
// real 代付态：先在事务外 async 创建代付单（网络调用）拿回执号，再 transition 落 paid（同步事务纯落库）；
// 预创建失败 → 状态留 approved 可重试（不落无回执 paid）。mock 态：transition 内同步生成（现状不变）。
router.post('/cashout/:cashout_id/:action', adminAuth, resourceAs('cashout', 'update'), async (req, res) => {
  const db = getDB();
  const { cashout_id, action } = req.params;
  if (!['approved', 'paid', 'rejected'].includes(action)) return res.json({ code: 400, msg: 'action debe ser approved|paid|rejected.', data: null });
  try {
    let payoutResult = null;
    // L44：AML 风险闸门——标记未解除的出金单不可 paid（须人工 resolveRisk）
    if (action === 'paid') {
      const aml = require('../config/aml');
      const risk = aml.hasUnresolvedRisk(db, cashout_id);
      if (risk) return res.json({ code: 423, msg: 'ERR_AML_RISK: ' + risk.reason + ' — requiere desbloqueo manual antes del pago', data: { rule: risk.rule } });
    }
    if (action === 'paid' && require('../services/payout').mode() === 'real') {
      const row = db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(cashout_id);
      if (!row) return res.json({ code: 404, msg: 'cashout no encontrada', data: null });
      if (row.status !== 'approved') return res.json({ code: 422, msg: `ERR_BAD_TRANSITION: ${row.status} → paid`, data: null });
      payoutResult = await require('../services/payout').real.payout(db, row); // 失败抛错→approved 可重试
    }
    const row = cashoutLib.transition(db, cashout_id, action, { admin_id: req.admin && req.admin.id, note: (req.body || {}).note || null, payoutResult });
    return res.json({ code: 200, msg: 'success', data: row });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    throw e;
  }
});


// ============ L31 日终对账：出金单状态汇总 + 钱包恒等式 + 超时挂账清点 ============
// GET /admin/cashout/reconciliation?date=YYYY-MM-DD（缺省今天，墨西哥城日界 G-08）
router.get('/cashout/reconciliation', adminAuth, resourceAs('cashout', 'list'), (req, res) => {
  const db = getDB();
  const date = String(req.query.date || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }));
  const from = date + ' 06:00:00'; // CDMX 零点 = UTC 06:00（无夏令时，G-08）
  const endDay = new Date(new Date(date + 'T06:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
  const to = endDay + ' 06:00:00';
  const byStatus = {};
  for (const r of db.prepare('SELECT status, count(*) c FROM cashout WHERE created_at >= ? AND created_at < ? GROUP BY status').all(from, to)) {
    byStatus[r.status] = r.c;
  }
  const stale = db.prepare(`SELECT cashout_id, provider_status, updated_at FROM cashout
    WHERE provider_status = 'processing' AND updated_at < datetime('now', '-20 minutes') ORDER BY updated_at`).all();
  const identity = require('../lib/wallet-ledger').checkIdentity(db, { limit: 20 });
  return res.json({ code: 200, msg: 'success', data: { date, by_status: byStatus, stale_processing: stale, identity } });
});

// ============ admin cashout 队列 ============
router.get('/cashout/queue', adminAuth, resourceAs('cashout', 'list'), (req, res) => {
  const db = getDB();
  const status = req.query.status || 'review';
  const rows = db.prepare('SELECT * FROM cashout WHERE status = ? ORDER BY id DESC LIMIT 100').all(String(status));
  // L29：脱敏（CLABE 中段打码）+ provider 派生视图（queued/processing/failed/settled 按卡面口径展示）
  const items = rows.map((r) => ({
    ...r,
    clabe_masked: r.clabe ? String(r.clabe).slice(0, 3) + '****' + String(r.clabe).slice(-3) : '',
    view_state: r.status === 'paid' ? 'settled'
      : (r.provider_status === 'failed' ? 'failed'
        : (r.provider_status === 'processing' || r.provider_status === 'accepted' ? 'processing'
          : (r.provider_status === 'retryable' ? 'retryable' : r.status))),
    can_retry: r.status === 'approved' && ['failed', 'retryable'].includes(r.provider_status),
  }));
  return res.json({ code: 200, msg: 'success', data: { items } });
});

// ============ L29 安全重试：approved 且 provider failed/retryable → 重新提交代付 ============
// 权限同 cashout update；重试走 real.payout 同一路径（重试锁+幂等键+计数上限在 payout 内，L28）。

// ============ admin 数字码导入（L07 工具的后台入口——运营免 CLI） ============
// POST /admin/digital_codes/import  body {csv: "goods_id,vendor,code\n...", dry_run?:true}
// 幂等（UNIQUE(code,vendor) OR IGNORE）；seed_pool 拒绝；与 CLI scripts/import-digital-codes.js 同一实现
router.post('/digital_codes/import', adminAuth, resourceAs('digital_code', 'update'), (req, res) => {
  const db = getDB();
  const { csv, dry_run: dryRun } = req.body || {};
  if (!csv || !String(csv).trim()) return res.json({ code: 422, msg: 'ERR_CSV_EMPTY: el contenido csv es obligatorio (formato goods_id,vendor,code)', data: null });
  try {
    const { importCodes } = require('../scripts/import-digital-codes');
    const stats = importCodes(db, String(csv), { dryRun: !!dryRun });
    const stock = require('../lib/digital-code').realStock(db);
    const realTotal = Object.values(stock).reduce((s, n) => s + n, 0);
    return res.json({ code: 200, msg: 'success', data: { ...stats, real_stock_total: realTotal } });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[admin/digital_codes]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// 码池库存总览（真实码/假码分列，运营补货依据）
router.get('/digital_codes/stock', adminAuth, resourceAs('digital_code', 'list'), (req, res) => {
  const db = getDB();
  const rows = db.prepare(`
    SELECT g.id AS goods_id, g.name,
      SUM(CASE WHEN c.vendor != 'seed_pool' AND c.status = 'available' THEN 1 ELSE 0 END) AS real_available,
      SUM(CASE WHEN c.vendor = 'seed_pool' AND c.status = 'available' THEN 1 ELSE 0 END) AS seed_available
    FROM blind_box_goods g LEFT JOIN digital_code c ON c.goods_id = g.id
    WHERE g.status = 1 AND g.mx_meta IS NOT NULL AND g.mx_meta LIKE '%digital%'
    GROUP BY g.id ORDER BY real_available ASC, g.id`).all();
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});


// ============ 运营补发（LOOP-K N05 / G-27）：唯一合规补发入口，只进 balance_mx，来源 admin_grant ============
const GRANT_KEY = 'wallet_grant';
// 缺省上限（有限值；N05 决策）：单笔 MX$500 / 单日 MX$2,000（分）
const GRANT_DEFAULT_LIMITS = { max_single_cents: 50000, max_daily_cents: 200000 };

function grantLimits(db) {
  try {
    const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(GRANT_KEY);
    if (!row) return { ...GRANT_DEFAULT_LIMITS };
    const v = JSON.parse(row.value || '{}');
    const out = { ...GRANT_DEFAULT_LIMITS };
    if (Number.isInteger(v.max_single_cents) && v.max_single_cents > 0) out.max_single_cents = v.max_single_cents;
    if (Number.isInteger(v.max_daily_cents) && v.max_daily_cents > 0) out.max_daily_cents = v.max_daily_cents;
    return out;
  } catch { return { ...GRANT_DEFAULT_LIMITS }; }
}

// 墨西哥城当日（UTC-6，无夏令时，G-08）零点，折算成库里 created_at 的 UTC 字符串格式（YYYY-MM-DD HH:MM:SS）
function mxDayStartSql() {
  const now = new Date();
  const mxDay = new Date(now.getTime() - 6 * 3600 * 1000).toISOString().slice(0, 10);
  return mxDay + ' 06:00:00'; // CDMX 零点 = 06:00 UTC
}

function saveGrantLimits(db, limits) {
  db.prepare("INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .run(GRANT_KEY, JSON.stringify(limits));
}

// wallet_grant.* 权限点：映射到 requirePermission 的资源-动作校验（权限组 rules 里写 wallet_grant.create/list/update）
function resourcePerm(resource, action) {
  return (req, res, next) => {
    req.params.table = resource;
    return requirePermission(action)(req, res, () => audit(action)(req, res, next));
  };
}

// 补发：入参严格白名单——多出任何字段整单被拒（任何指向 prize_cash 的请求因此被拒）
router.post('/wallet_grant', adminAuth, resourcePerm('wallet_grant', 'create'), (req, res) => {
  const db = getDB();
  try {
    const body = req.body || {};
    const allowed = ['member_id', 'amount_cents', 'reason', 'request_id'];
    for (const k of Object.keys(body)) {
      if (!allowed.includes(k)) return res.json({ code: 400, msg: 'ERR_UNKNOWN_FIELD', data: { field: k } });
    }
    const { member_id, amount_cents, reason, request_id } = body;
    if (!Number.isInteger(member_id) || member_id <= 0) return res.json({ code: 400, msg: 'ERR_BAD_MEMBER: member_id debe ser un entero positivo', data: null });
    if (!Number.isInteger(amount_cents) || amount_cents <= 0) return res.json({ code: 400, msg: 'ERR_BAD_AMOUNT: amount_cents debe ser un entero positivo', data: null });
    const reasonText = typeof reason === 'string' ? reason.trim() : '';
    if (reasonText.length < 5 || reasonText.length > 200) return res.json({ code: 400, msg: 'ERR_BAD_REASON: el motivo debe tener 5-200 caracteres', data: null });
    if (typeof request_id !== 'string' || !request_id.trim() || request_id.length > 100) return res.json({ code: 400, msg: 'ERR_BAD_REQUEST_ID: request_id es obligatorio (máx. 100 caracteres)', data: null });

    const member = db.prepare('SELECT id, status FROM member WHERE id = ?').get(member_id);
    if (!member || member.status !== 1) return res.json({ code: 404, msg: 'Miembro no encontrado', data: null });

    // 幂等：先查流水——同 request_id 且会员/金额/理由都相同 → 返回原结果；变参 → 409
    const prior = db.prepare("SELECT * FROM mx_wallet_ledger WHERE source = 'admin_grant' AND request_key = ? ORDER BY id DESC LIMIT 1").get(request_id.trim());
    if (prior) {
      let priorMeta = {};
      try { priorMeta = JSON.parse(prior.meta_json || '{}'); } catch { priorMeta = {}; }
      const same = priorMeta.member_id === member_id && prior.amount_cents === amount_cents && priorMeta.reason === reasonText;
      if (!same) return res.json({ code: 409, msg: 'ERR_REQUEST_ID_CONFLICT: mismo id con parámetros distintos', data: null });
      return res.json({ code: 200, msg: 'success', idempotent: true, data: { member_id: priorMeta.member_id, amount_cents: prior.amount_cents, balance_after_cents: prior.balance_after_cents, reason: priorMeta.reason, created_at: prior.created_at } });
    }

    // 上限：单笔 + 同一会员当日（墨西哥城时间，G-08）admin_grant 流水合计
    const limits = grantLimits(db);
    if (amount_cents > limits.max_single_cents) return res.json({ code: 422, msg: 'ERR_GRANT_LIMIT_EXCEEDED: supera el límite por operación', data: { limits } });
    const dayStart = mxDayStartSql();
    const daily = db.prepare('SELECT COALESCE(SUM(amount_cents), 0) s FROM mx_wallet_ledger WHERE source = ? AND member_id = ? AND created_at >= ?').get('admin_grant', member_id, dayStart).s;
    if (daily + amount_cents > limits.max_daily_cents) return res.json({ code: 422, msg: 'ERR_GRANT_LIMIT_EXCEEDED: supera el límite diario', data: { limits, granted_today: daily } });

    try {
      const balanceAfter = wallet.credit(db, member_id, amount_cents, 'balance', 'admin_grant', 'grant:' + request_id.trim(), {
        requestKey: request_id.trim(),
        meta: { admin_id: req.admin.id, admin_username: req.admin.username, reason: reasonText, member_id, amount_cents },
      });
      const row = db.prepare("SELECT created_at FROM mx_wallet_ledger WHERE source = 'admin_grant' AND request_key = ?").get(request_id.trim());
      return res.json({ code: 200, msg: 'success', data: { member_id, amount_cents, balance_after_cents: balanceAfter, reason: reasonText, created_at: row ? row.created_at : null } });
    } catch (e) {
      if (e.code === 'ERR_REQUEST_KEY_DUPLICATED') return res.json({ code: 409, msg: 'ERR_REQUEST_ID_CONFLICT: mismo id en concurrencia', data: null });
      throw e;
    }
  } catch (e) {
    return res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 上限读取/修改（都要正整数；写审计——resourcePerm 已带 audit）
router.get('/wallet_grant/limits', adminAuth, resourcePerm('wallet_grant', 'list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: grantLimits(getDB()) });
});
router.post('/wallet_grant/limits', adminAuth, resourcePerm('wallet_grant', 'update'), (req, res) => {
  const { max_single_cents, max_daily_cents } = req.body || {};
  if (!Number.isInteger(max_single_cents) || max_single_cents <= 0 || !Number.isInteger(max_daily_cents) || max_daily_cents <= 0) {
    return res.json({ code: 400, msg: 'ERR_BAD_LIMITS: ambos límites deben ser enteros positivos', data: null });
  }
  saveGrantLimits(getDB(), { max_single_cents, max_daily_cents });
  return res.json({ code: 200, msg: 'success', data: { max_single_cents, max_daily_cents } });
});

// 补发记录（只列 admin_grant 流水；按会员/操作人/日期筛选，sum_cents 为筛选条件合计）
router.get('/wallet_grant/logs', adminAuth, resourcePerm('wallet_grant', 'list'), (req, res) => {
  const db = getDB();
  const { member_id, admin_id, date } = req.query;
  let page = Number(req.query.page || 1);
  let limit = Number(req.query.limit || 20);
  if (!Number.isSafeInteger(page) || page < 1) page = 1;
  if (!Number.isSafeInteger(limit) || limit < 1) limit = 20;
  if (limit > 100) limit = 100;
  const where = ["source = 'admin_grant'"]; const args = [];
  if (member_id) { where.push('member_id = ?'); args.push(Number(member_id)); }
  if (date) {
    const start = String(date) + ' 06:00:00'; // CDMX 零点 = 06:00 UTC
    const end = String(date) + ' 06:00:00'; // < 次日零点：用日期字符串 +1 天
    const endDay = new Date(new Date(String(date) + 'T06:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
    where.push('created_at >= ? AND created_at < ?'); args.push(start, endDay + ' 06:00:00');
  }
  if (admin_id) { where.push("meta_json LIKE ?"); args.push('%"admin_id":' + Number(admin_id) + '%'); }
  const whereSql = 'WHERE ' + where.join(' AND ');
  const total = db.prepare('SELECT COUNT(*) c FROM mx_wallet_ledger ' + whereSql).get(...args).c;
  const sum = db.prepare('SELECT COALESCE(SUM(amount_cents), 0) s FROM mx_wallet_ledger ' + whereSql).get(...args).s;
  const list = db.prepare('SELECT id, member_id, amount_cents, biz_ref, request_key, balance_after_cents, meta_json, created_at FROM mx_wallet_ledger ' + whereSql + ' ORDER BY id DESC LIMIT ? OFFSET ?').all(...args, limit, (page - 1) * limit);
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, sum_cents: sum, list } });
});

// ============ N12 发货台（G-37/G-80/G-82） ============
const shippingRoutePermission = (operation) => (req, res, next) => {
  req.params.table = 'mx_shipping';
  return requirePermission(operation)(req, res, () => audit(operation)(req, res, next));
};

router.get('/shipping/queue', adminAuth, shippingRoutePermission('list'), (req, res) => {
  const db = getDB();
  const status = String(req.query.status || 'all');
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const where = [];
  const args = [];
  if (status === 'creating' || status === 'queued' || status === 'delivered') { where.push('s.status = ?'); args.push(status); }
  else if (status === 'in_transit') { where.push("s.status IN ('picked','in_transit')"); }
  else if (status === 'incident') { where.push('s.incident_flag = 1'); }
  const predicate = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM mx_shipping s ${predicate}`).get(...args).c;
  const items = db.prepare(`SELECT s.id, s.shipping_id, s.status, s.label_no, s.fee, s.carrier, s.incident_flag, s.incident_note,
      s.recipient_name, s.recipient_city, s.recipient_state, s.created_at, s.updated_at
    FROM mx_shipping s ${predicate} ORDER BY s.id DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, items } });
});

router.get('/shipping/detail', adminAuth, shippingRoutePermission('detail'), (req, res) => {
  const db = getDB();
  const row = db.prepare(`SELECT s.*, p.goods_name, p.goods_id, p.value_basis, p.status AS prize_status
    FROM mx_shipping s LEFT JOIN prize_record p ON p.id = s.prize_record_id
    WHERE s.shipping_id = ?`).get(String(req.query.shipping_id || ''));
  if (!row) return res.json({ code: 404, msg: 'ERR_NOT_FOUND: Envío no encontrado', data: null });
  // M28：地址电话脱敏——后台运营需要识别单据但不需要完整联系方式（真实地址不进报告/日志）
  const maskPhone = (p) => { const s = String(p || ''); return s.length >= 8 ? s.slice(0, 3) + '****' + s.slice(-2) : '****'; };
  const maskStreet = (s) => { const t = String(s || ''); return t.length > 8 ? t.slice(0, 8) + '…' : t; };
  row.recipient_phone = maskPhone(row.recipient_phone);
  row.recipient_street = maskStreet(row.recipient_street);
  row.recipient_district = maskStreet(row.recipient_district);
  return res.json({ code: 200, msg: 'success', data: row });
});

router.get('/shipping/track', adminAuth, shippingRoutePermission('detail'), async (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(String(req.query.shipping_id || ''));
  if (!row) return res.json({ code: 404, msg: 'ERR_NOT_FOUND: Envío no encontrado', data: null });
  try {
    const track = await threePL.trackView(row);
    return res.json({ code: 200, msg: 'success', data: { shipping_id: row.shipping_id, status: row.status, track } });
  } catch (e) { return res.json({ code: e.businessCode || 503, msg: e.message, data: null }); }
});

router.post('/shipping/:shipping_id/incident', adminAuth, shippingRoutePermission('update'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT id FROM mx_shipping WHERE shipping_id = ?').get(req.params.shipping_id);
  if (!row) return res.json({ code: 404, msg: 'ERR_NOT_FOUND: Envío no encontrado', data: null });
  const note = String((req.body || {}).note || '').trim();
  if (!note) return res.json({ code: 422, msg: 'ERR_BAD_NOTE: El motivo es obligatorio', data: null });
  db.prepare("UPDATE mx_shipping SET incident_flag=1, incident_note=?, incident_by=?, incident_at=datetime('now'), updated_at=datetime('now') WHERE id=?")
    .run(note, req.admin.id, row.id);
  return res.json({ code: 200, msg: 'Incidencia marcada', data: { shipping_id: req.params.shipping_id } });
});

router.post('/shipping/:shipping_id/cancel', adminAuth, shippingRoutePermission('update'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ?').get(req.params.shipping_id);
  if (!row) return res.json({ code: 404, msg: 'ERR_NOT_FOUND: Envío no encontrado', data: null });
  if (row.label_no) return res.json({ code: 409, msg: 'ERR_SHIPPING_CANNOT_CANCEL: Un envío con guía no puede cancelarse', data: null });
  if (row.status !== 'creating') return res.json({ code: 409, msg: 'ERR_SHIPPING_CANNOT_CANCEL: El envío ya terminó', data: null });
  const shipping = require('./shipping-mx');
  shipping.compensation(db, row.shipping_id, 'admin_cancel');
  return res.json({ code: 200, msg: 'Envío cancelado', data: { shipping_id: row.shipping_id } });
});

// ============ N14/N16 身份验证与 UIF 申报 ============
const kycPermission = (operation) => (req, res, next) => {
  req.params.table = 'mx_kyc';
  return requirePermission(operation)(req, res, () => audit(operation)(req, res, next));
};
const uifPermission = (operation) => (req, res, next) => {
  req.params.table = 'mx_uif_report';
  return requirePermission(operation)(req, res, () => audit(operation)(req, res, next));
};
function explicitAudit(db, req, action, resource, resourceId, details) {
  db.prepare(`INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details, ip, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(req.admin?.id || null, req.admin?.username || 'anonymous', action, resource,
    resourceId == null ? null : String(resourceId), details ? JSON.stringify(details) : null, req.ip || null, req.headers['user-agent'] || null);
}
router.get('/kyc/queue', adminAuth, kycPermission('list'), (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
  const rows = getDB().prepare('SELECT member_id, status, doc_type, full_name, reject_reason, reviewed_by, reviewed_at, created_at, updated_at FROM mx_kyc WHERE status = ? ORDER BY updated_at DESC').all(status);
  return res.json({ code: 200, msg: 'success', data: { items: rows } });
});
router.get('/kyc/detail', adminAuth, kycPermission('detail'), (req, res) => {
  const row = getDB().prepare('SELECT member_id, status, doc_type, full_name, reject_reason, reviewed_by, reviewed_at, created_at, updated_at FROM mx_kyc WHERE member_id = ?').get(Number(req.query.member_id));
  if (!row) return res.json({ code: 404, msg: 'ERR_NOT_FOUND: Verificación no encontrada', data: null });
  return res.json({ code: 200, msg: 'success', data: row });
});
router.post('/kyc/:member_id/review', adminAuth, kycPermission('update'), (req, res) => {
  try {
    const { decision, reason } = req.body || {};
    const row = cashoutLib.reviewKyc(getDB(), Number(req.params.member_id), decision, reason, req.admin.id);
    return res.json({ code: 200, msg: 'success', data: { status: row.status, reject_reason: row.reject_reason || null } });
  } catch (e) { return res.json({ code: e.businessCode || 422, msg: e.message, data: null }); }
});
router.get('/kyc/:member_id/image', adminAuth, kycPermission('detail'), (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT id_image_url FROM mx_kyc WHERE member_id = ?').get(Number(req.params.member_id));
  // L40：短时签名 URL——提供 exp/sig 时校验（过期/无效 403）；审核页未提供时走 admin 鉴权直读（审计照记）
  const kycStorage = require('../services/kyc-storage');
  if (req.query.exp || req.query.sig) {
    const v = kycStorage.verifySignedUrl(Number(req.params.member_id), row && row.id_image_url, req.query.exp, req.query.sig);
    if (!v.ok) return res.status(403).json({ code: 403, msg: 'ERR_KYC_URL: ' + v.reason, data: null });
  }
  if (!row || !row.id_image_url || row.id_image_url.includes('..') || path.basename(row.id_image_url) !== row.id_image_url) return res.status(404).json({ code: 404, msg: 'ERR_NOT_FOUND: Imagen no encontrada', data: null });
  const file = path.join(process.env.KYC_PRIVATE_DIR || path.join(__dirname, '../../private-kyc'), row.id_image_url);
  if (!fs.existsSync(file)) return res.status(404).json({ code: 404, msg: 'ERR_NOT_FOUND: Imagen no encontrada', data: null });
  explicitAudit(db, req, 'view', 'mx_kyc', req.params.member_id, { action: 'view_image' });
  return res.sendFile(file);
});
router.get('/uif/thresholds', adminAuth, uifPermission('list'), (req, res) => {
  return res.json({ code: 200, msg: 'success', data: cashoutLib.getUma(getDB()) });
});
router.post('/uif/thresholds', adminAuth, uifPermission('update'), (req, res) => {
  const body = req.body || {};
  if (![body.uma_mxn, body.id_image_threshold_uma, body.uif_threshold_uma].every((v) => Number.isFinite(Number(v)) && Number(v) > 0)) return res.json({ code: 422, msg: 'ERR_BAD_THRESHOLD: Los umbrales deben ser positivos', data: null });
  const data = cashoutLib.setUma(getDB(), { uma_mxn: Number(body.uma_mxn), id_image_threshold_uma: Number(body.id_image_threshold_uma), uif_threshold_uma: Number(body.uif_threshold_uma) });
  return res.json({ code: 200, msg: 'success', data });
});
function csvValue(value) { const s = value == null ? '' : String(value); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
router.get('/uif/export.csv', adminAuth, uifPermission('export'), (req, res) => {
  const db = getDB();
  const from = String(req.query.from || '0000-01-01') + ' 00:00:00';
  const to = String(req.query.to || '9999-12-31') + ' 23:59:59';
  const columns = ['cashout_id','member_id','amount_cents','currency','country','fee_cents','clabe','clabe_name','uma_mxn','threshold_uma','threshold_cents','determination_mode','created_at'];
  const rows = db.prepare(`SELECT ${columns.join(',')} FROM mx_uif_report WHERE created_at >= ? AND created_at <= ? ORDER BY id`).all(from, to);
  explicitAudit(db, req, 'export', 'mx_uif_report', null, { from, to, count: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="uif-reports.csv"');
  return res.send([columns.join(','), ...rows.map((r) => columns.map((c) => csvValue(r[c])).join(','))].join('\n'));
});

// ============ N46 交易与履约域（G-80/G-82）：只读接口 + 对账 ============
// 五个接口全部只读（交易记录不提供后台改写）；资源权限 = 表名（requirePermission 按 req.params.table 校验）。
const ledgerLib = require('../lib/wallet-ledger');
const paginate = (req) => {
  let page = Number(req.query.page || 1);
  let limit = Number(req.query.limit || 20);
  if (!Number.isSafeInteger(page) || page < 1) page = 1;
  if (!Number.isSafeInteger(limit) || limit < 1) limit = 20;
  if (limit > 100) limit = 100;
  return { page, limit, offset: (page - 1) * limit };
};
// 日期筛选按墨西哥城日界（G-08）：列名传调用方自己的时间列
function mxDayFilter(column, query) {
  const { clauses, args } = ledgerLib.mxDayRange(query.from, query.to);
  return { sql: clauses.map((c) => c.replace('created_at', column)).join(' AND '), args };
}

// 开盒记录（fair_open_record 联盒子名与槽位名）
router.get('/opens/list', adminAuth, resourceAs('fair_open_record', 'list'), (req, res) => {
  const db = getDB();
  const { page, limit, offset } = paginate(req);
  const where = [];
  const args = [];
  if (req.query.member_id) { where.push('f.member_id = ?'); args.push(Number(req.query.member_id)); }
  if (req.query.box_id) { where.push('f.box_id = ?'); args.push(Number(req.query.box_id)); }
  const day = mxDayFilter('f.created_at', req.query);
  if (day.sql) { where.push(day.sql); args.push(...day.args); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM fair_open_record f ${whereSql}`).get(...args).c;
  const list = db.prepare(`
    SELECT f.id, f.created_at, f.member_id, f.box_id, b.name AS box_name, f.goods_id, g.goods_name AS goods_name, f.open_id
    FROM fair_open_record f
    LEFT JOIN blind_box b ON b.id = f.box_id
    LEFT JOIN blind_box_goods g ON g.id = f.goods_id
    ${whereSql} ORDER BY f.id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// 回购记录（prize_record.status=1；金额只取流水 meta.lines，不推算）
router.get('/recycles/list', adminAuth, resourceAs('prize_record', 'list'), (req, res) => {
  const db = getDB();
  const { page, limit, offset } = paginate(req);
  const where = ['p.status = 1'];
  const args = [];
  if (req.query.member_id) { where.push('p.member_id = ?'); args.push(Number(req.query.member_id)); }
  if (req.query.box_id) { where.push('p.box_id = ?'); args.push(Number(req.query.box_id)); }
  const day = mxDayFilter('p.updated_at', req.query);
  if (day.sql) { where.push(day.sql); args.push(...day.args); }
  const whereSql = 'WHERE ' + where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) c FROM prize_record p ${whereSql}`).get(...args).c;
  const rows = db.prepare(`
    SELECT p.id, p.updated_at AS recycled_at, p.member_id, p.box_id, p.goods_id, p.goods_name, p.value_basis,
      g.mx_meta AS slot_mx_meta, l.id AS ledger_id, l.amount_cents, l.meta_json
    FROM prize_record p
    LEFT JOIN blind_box_goods g ON g.id = p.goods_id
    LEFT JOIN mx_wallet_ledger l ON l.pool = 'prize_cash' AND l.source = 'recycle'
      AND EXISTS (SELECT 1 FROM json_each(l.meta_json, '$.lines') je WHERE je.value->>'prize_id' = CAST(p.id AS TEXT))
    ${whereSql} ORDER BY p.id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  const list = rows.map((r) => {
    let line = null;
    if (r.ledger_id != null) {
      try {
        const meta = JSON.parse(r.meta_json || '{}');
        line = (meta.lines || []).find((x) => Number(x.prize_id) === Number(r.id)) || null;
      } catch { line = null; }
    }
    let fulfill_type = null;
    try { fulfill_type = (JSON.parse(r.slot_mx_meta || '{}') || {}).fulfill_type || null; } catch { fulfill_type = null; }
    return {
      id: r.id, recycled_at: r.recycled_at, member_id: r.member_id, box_id: r.box_id,
      goods_id: r.goods_id, goods_name: r.goods_name, value_basis: r.value_basis, fulfill_type,
      ledger_id: line ? r.ledger_id : null,
      amount_cents: line ? line.amount_cents : null,
      rate_bps: line ? line.rate_bps : null,
    };
  });
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// 支付流水（mxpay_order；不返回 voucher_json）
router.get('/payments/list', adminAuth, resourceAs('mxpay_order', 'list'), (req, res) => {
  const db = getDB();
  const { page, limit, offset } = paginate(req);
  const where = [];
  const args = [];
  if (req.query.member_id) { where.push('o.member_id = ?'); args.push(Number(req.query.member_id)); }
  if (req.query.status) { where.push('o.status = ?'); args.push(String(req.query.status)); }
  if (req.query.channel) { where.push('o.channel = ?'); args.push(String(req.query.channel)); }
  const day = mxDayFilter('o.created_at', req.query);
  if (day.sql) { where.push(day.sql); args.push(...day.args); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM mxpay_order o ${whereSql}`).get(...args).c;
  const list = db.prepare(`
    SELECT o.pay_id, o.member_id, o.channel, o.amount, o.bonus, o.currency, o.status, o.provider_txn_id,
      o.country_code, o.created_at, o.paid_at
    FROM mxpay_order o ${whereSql} ORDER BY o.rowid DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// 钱包流水（mx_wallet_ledger；不返回 request_key）
router.get('/wallet_ledger/list', adminAuth, resourceAs('mx_wallet_ledger', 'list'), (req, res) => {
  const db = getDB();
  const { page, limit, offset } = paginate(req);
  const where = [];
  const args = [];
  if (req.query.member_id) { where.push('l.member_id = ?'); args.push(Number(req.query.member_id)); }
  if (req.query.pool) { where.push('l.pool = ?'); args.push(String(req.query.pool)); }
  if (req.query.source) { where.push('l.source = ?'); args.push(String(req.query.source)); }
  const day = mxDayFilter('l.created_at', req.query);
  if (day.sql) { where.push(day.sql); args.push(...day.args); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM mx_wallet_ledger l ${whereSql}`).get(...args).c;
  const rows = db.prepare(`
    SELECT l.id, l.member_id, l.pool, l.direction, l.amount_cents, l.source, l.biz_ref,
      l.balance_after_cents, l.meta_json, l.created_at, m.currency_code
    FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
    ${whereSql} ORDER BY l.id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  const list = rows.map((r) => {
    let meta = null;
    try { meta = r.meta_json ? JSON.parse(r.meta_json) : null; } catch { meta = null; }
    return {
      id: r.id, member_id: r.member_id, pool: r.pool, direction: r.direction, amount_cents: r.amount_cents,
      source: r.source, biz_ref: r.biz_ref, balance_after_cents: r.balance_after_cents,
      currency_code: r.currency_code || null, meta, created_at: r.created_at,
    };
  });
  return res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// 对账：全库校验「每个会员两池余额各等于其流水的有符号之和」（G-77；只读，复用 wallet-ledger 的函数）
router.get('/wallet_ledger/reconcile', adminAuth, resourceAs('mx_wallet_ledger', 'list'), (req, res) => {
  const result = ledgerLib.checkIdentity(getDB(), { limit: 100 });
  return res.json({ code: 200, msg: 'success', data: result });
});

module.exports = router;
