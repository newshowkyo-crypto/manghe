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
router.post('/exchange_goods', require('../lib/feature-retired').featureRetired); // LOOP-K N02：积分兑换写冻结字段，G-22 关停

module.exports = router;
