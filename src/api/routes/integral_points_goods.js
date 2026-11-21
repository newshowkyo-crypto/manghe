/**
 * 原版 H5 integral_points_goods 路由
 * 积分商城：分类/列表/详情/兑换（库存扣减+幂等+地址校验）
 */
const express = require('express');
const { getDB } = require('../lib/db');
const { bodyHash, ensureTable: ensureIdemTable, findExisting: findIdem, saveResult: saveIdem } = require('../lib/idempotency');
const { toCents, fromCents } = require('../lib/money');

const router = express.Router();

ensureIdemTable(getDB());

const ACTION_EXCHANGE_GOODS = 'integral_goods_exchange';

function normalizeMemberCurrency(db, memberId) {
  const row = db.prepare('SELECT currency_code FROM member WHERE id = ?').get(memberId);
  const code = typeof row?.currency_code === 'string' ? row.currency_code.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : 'CNY';
}

function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

// ==================== 积分商品分类 ====================
router.get('/get_categories', (req, res) => {
  const db = getDB();
  const categories = db.prepare('SELECT * FROM integral_goods_category WHERE status = 1').all();
  res.json({ code: 200, msg: 'success', data: categories });
});

// ==================== 积分商品列表 ====================
router.get('/goods_list', (req, res) => {
  const { page = 1, limit = 12, myself_level = 0, can_exchange = 0, category_id } = req.query;
  const db = getDB();
  
  let whereClause = 'WHERE status = 1';
  const params = [];
  
  if (category_id) {
    whereClause += ' AND category_id = ?';
    params.push(category_id);
  }
  
  if (can_exchange === '1') {
    whereClause += ' AND integral_price > 0';
  }
  
  const list = db.prepare(`
    SELECT * FROM integral_goods
    ${whereClause}
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: list });
});

// ==================== 积分商品详情 ====================
router.get('/goods_detail', (req, res) => {
  const { id } = req.query;
  const db = getDB();
  
  const goods = db.prepare('SELECT * FROM integral_goods WHERE id = ?').get(id);
  if (!goods) {
    return res.json({ code: 404, msg: '商品不存在', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: goods });
});

// ==================== 积分兑换商品 ====================
router.post('/exchange_goods', (req, res) => {
  const memberId = req.user.id;
  const { goods_id, address_id, request_id } = req.body;
  const db = getDB();
  
  if (!goods_id) {
    return res.json({ code: 400, msg: '商品ID不能为空', data: null });
  }
  if (!address_id) {
    return res.json({ code: 400, msg: '地址ID不能为空', data: null });
  }
  const request = request_id && String(request_id).trim();
  if (!request) {
    return res.json({ code: 400, msg: '请提供有效request_id', data: null });
  }
  const hash = bodyHash(ACTION_EXCHANGE_GOODS, { member_id: memberId, goods_id: Number(goods_id), address_id: Number(address_id) });
  
  try {
    const result = db.transaction(() => {
      const old = findIdem(db, memberId, ACTION_EXCHANGE_GOODS, request);
      if (old) {
        if (old.body_hash !== hash) fail(409, 'request_id已存在但请求内容不同');
        return JSON.parse(old.result_json);
      }
      const goods = db.prepare('SELECT * FROM integral_goods WHERE id = ? AND status = 1').get(goods_id);
      if (!goods) fail(404, '商品不存在');
      if (goods.stock !== null && goods.stock <= 0) fail(400, '商品库存不足');
      const address = db.prepare('SELECT id FROM member_address WHERE id = ? AND member_id = ?').get(address_id, memberId);
      if (!address) fail(404, '地址不存在');
      const user = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
      if (!user) fail(404, '用户不存在');
      const price = Number(goods.integral_price);
      if (!Number.isFinite(price) || price <= 0) fail(500, '商品价格配置异常');
      const priceCents = toCents(price, normalizeMemberCurrency(db, memberId));
      if (user.integral < priceCents) fail(400, '积分不足');
      // 扣减积分
      db.prepare('UPDATE member SET integral = integral - ? WHERE id = ?').run(priceCents, memberId);
      // 扣减库存
      if (goods.stock !== null) {
        const stockUpdate = db.prepare('UPDATE integral_goods SET stock = stock - 1 WHERE id = ? AND stock > 0').run(goods_id);
        if (stockUpdate.changes === 0) fail(400, '商品库存不足');
      }
      // 创建积分订单
      const orderId = Number(db.prepare('INSERT INTO integral_order (member_id, goods_id, address_id, integral, status) VALUES (?, ?, ?, ?, 0)')
        .run(memberId, goods_id, address_id, priceCents).lastInsertRowid);
      const out = { order_id: orderId, goods_id: Number(goods_id), integral: priceCents, remaining_integral: user.integral - priceCents };
      saveIdem(db, memberId, ACTION_EXCHANGE_GOODS, request, hash, out);
      return out;
    }).immediate();
    res.json({ code: 200, msg: '兑换成功', data: result });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

module.exports = router;
