/**
 * 原版 H5 integral_points_coupon 路由
 * 覆盖 integral_points_coupon 组全部端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 积分优惠券详情 ====================
router.get('/detail', (req, res) => {
  const { id } = req.query;
  const db = getDB();
  
  const coupon = db.prepare('SELECT * FROM coupon_integral WHERE id = ?').get(id);
  if (!coupon) {
    return res.json({ code: 404, msg: '优惠券不存在', data: null });
  }
  
  res.json({ code: 200, msg: 'success', data: coupon });
});

// ==================== 积分优惠券列表 ====================
router.get('/index', (req, res) => {
  const db = getDB();
  const coupons = db.prepare('SELECT * FROM coupon_integral WHERE status = 1').all();
  res.json({ code: 200, msg: 'success', data: coupons });
});

// ==================== 积分兑换优惠券 ====================
router.post('/exchange', require('../lib/feature-retired').featureRetired); // LOOP-K N02：积分兑换写冻结字段，G-22 关停


module.exports = router;
