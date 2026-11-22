// 履约路由（任务卡 J19 / M6 / API规格 §5）
// GET /api/prizes（deliverable 过滤）+ POST /api/prize/shipping_request（MX 白名单校验）+ GET track
// 多国策略（约束 B11）：非 MX 用户实体奖不可发 → canjeable por saldo
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const threePL = require('../services/3pl'); // L06：Provider 抽象（TPL_MODE=mock|estafeta；生产禁 mock 面单）

const router = express.Router();

function mxConfig(db) {
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'shipping_mx'").get();
  const def = { free_threshold_cents: 50000, freight_cents: 12000 };
  if (!row) return def;
  try { return { ...def, ...JSON.parse(row.value) }; } catch { return def; }
}

/** 读持有品的可发性（mx_meta 供国家/品类判断） */
function prizeDeliverability(db, prizeId, memberId) {
  const prize = db.prepare('SELECT id, goods_id, goods_name FROM prize_record WHERE id = ? AND member_id = ? AND status = 0').get(prizeId, memberId);
  if (!prize) return { error: 'PRIZE_NOT_FOUND' };
  const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(prize.goods_id);
  let mx = null;
  try { mx = bg && bg.mx_meta ? JSON.parse(bg.mx_meta) : null; } catch { mx = null; }
  if (!mx) return { error: 'MX_META_MISSING' };
  return { prize, mx };
}

// GET /api/prizes?filter=deliverable — 按用户国家过滤（canjeable por saldo 标注）
router.get('/api/prizes', authMiddleware, (req, res) => {
  const db = getDB();
  const member = db.prepare('SELECT country_code FROM member WHERE id = ?').get(req.user.id);
  const country = (member && member.country_code) || 'MX';
  const onlyDeliverable = (req.query.filter || '') === 'deliverable';
  const bgs = db.prepare('SELECT id, box_id, goods_name, goods_level, mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL').all();
  const items = [];
  for (const bg of bgs) {
    let mx; try { mx = JSON.parse(bg.mx_meta); } catch { continue; }
    const deliverable = (mx.deliverable_countries || []).includes(country) || (mx.deliverable_countries || []).includes('*');
    if (onlyDeliverable && !deliverable) continue;
    items.push({
      goods_id: bg.id, box_id: bg.box_id, title: bg.goods_name, level: bg.goods_level,
      msrp_mx: mx.value_cents || 0, fulfill_type: mx.fulfill_type,
      deliverable, exchange_only: !deliverable, // canjeable por saldo
    });
  }
  return res.json({ code: 200, msg: 'success', data: { country, items } });
});

// POST /api/prize/shipping_request — 发货申请（MX 白名单 + 地址校验；L06 面单创建 async 化）
router.post('/api/prize/shipping_request', authMiddleware, async (req, res) => {
  try {
    const db = getDB();
    const { user_goods_id, address_id } = req.body || {};
    if (!user_goods_id || !address_id) return res.json({ code: 400, msg: 'user_goods_id 与 address_id 必填', data: null });
    const member = db.prepare('SELECT country_code FROM member WHERE id = ?').get(req.user.id);
    const country = (member && member.country_code) || 'MX';

    const d = prizeDeliverability(db, user_goods_id, req.user.id);
    if (d.error) return res.json({ code: d.error === 'PRIZE_NOT_FOUND' ? 404 : 422, msg: d.error, data: null });
    const deliverable = (d.mx.deliverable_countries || []).includes(country) || (d.mx.deliverable_countries || []).includes('*');
    if (!deliverable || country !== 'MX') {
      return res.json({ code: 409, msg: 'EXCHANGE_ONLY: este premio solo es canjeable por saldo en tu país', data: { exchange_only: true } });
    }

    // 地址校验：MX 邮编 5 位 + 手机 10 位
    const addr = db.prepare('SELECT * FROM member_address WHERE id = ? AND member_id = ?').get(address_id, req.user.id);
    if (!addr) return res.json({ code: 404, msg: 'Dirección no encontrada', data: null });
    if (!/^\d{5}$/.test(String(addr.postcode || ''))) return res.json({ code: 422, msg: 'ERR_BAD_POSTCODE: MX 邮编须 5 位', data: null });
    if (!/^\d{10}$/.test(String(addr.mobile || '').replace(/\D/g, ''))) return res.json({ code: 422, msg: 'ERR_BAD_PHONE: MX 手机须 10 位', data: null });

    // 运费：奖品价值 ≥ 包邮门槛免费，否则 12000 分（config 可改）
    const cfg = mxConfig(db);
    const valueCents = Number(d.mx.value_cents) || 0;
    const fee = valueCents >= cfg.free_threshold_cents ? 0 : cfg.freight_cents;

    const shippingId = 'S' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    const carrier = 'estafeta'; // 缺省承运商标识（skydropx 聚合态按服务等级自动分派，此值仅记录）
    // 真实 3PL 需要收件地址建单（skydropx）；mock/estafeta 忽略 payload
    const label = await threePL.createLabel(carrier, {
      address: {
        name: addr.consignee, phone: String(addr.mobile || '').replace(/\D/g, ''),
        street: addr.detail, city: addr.city, state: addr.province, postcode: addr.postcode, country: 'MX',
      },
      parcel: { weight_kg: 1, description: 'premio' },
    });
    db.prepare(`INSERT INTO mx_shipping
      (shipping_id, member_id, prize_record_id, address_id, carrier, label_no, fee, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', datetime('now'), datetime('now'))`)
      .run(shippingId, req.user.id, user_goods_id, address_id, carrier, label, fee);
    return res.json({ code: 200, msg: 'success', data: { shipping_id: shippingId, eta_days: '2-5', carrier, label_no: label, fee_mx: fee } });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[shipping]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// GET /api/prize/shipping/:id/track — 轨迹（mock 每查询 +1 步；estafeta 态本地不推步，webhook 联调期接）
router.get('/api/prize/shipping/:id/track', authMiddleware, async (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT * FROM mx_shipping WHERE shipping_id = ? AND member_id = ?').get(req.params.id, req.user.id);
  if (!row) return res.json({ code: 404, msg: '发货单不存在', data: null });
  db.prepare("UPDATE mx_shipping SET status = ?, updated_at = datetime('now') WHERE id = ?").run(threePL.advance(row.status), row.id);
  const fresh = db.prepare('SELECT * FROM mx_shipping WHERE id = ?').get(row.id);
  return res.json({ code: 200, msg: 'success', data: await threePL.trackView(fresh) }); // L06：真实态 async
});

module.exports = router;
