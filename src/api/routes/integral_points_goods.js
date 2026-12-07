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
  return /^[A-Z]{3}$/.test(code) ? code : 'MXN'; // U25：白名单兜底
}

function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

// ==================== 积分商品分类 ====================
router.get('/get_categories', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 U14

// ==================== 积分商品列表 ====================
router.get('/goods_list', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 U14

// ==================== 积分商品详情 ====================
router.get('/goods_detail', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 U14

// ==================== 积分兑换商品 ====================
router.post('/exchange_goods', require('../lib/feature-retired').featureRetired); // LOOP-K N02：积分兑换写冻结字段，G-22 关停

module.exports = router;
