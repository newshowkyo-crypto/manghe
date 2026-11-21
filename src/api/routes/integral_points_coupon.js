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
router.post('/exchange', (req, res) => {
  const memberId = req.user.id;
  const { coupon_id } = req.body;
  const db = getDB();
  
  const coupon = db.prepare('SELECT * FROM coupon_integral WHERE id = ? AND status = 1').get(coupon_id);
  if (!coupon) {
    return res.json({ code: 404, msg: '优惠券不存在', data: null });
  }
  
  const user = db.prepare('SELECT integral FROM member WHERE id = ?').get(memberId);
  if (!user) {
    return res.json({ code: 404, msg: '用户不存在', data: null });
  }
  if (user.integral < coupon.points) {
    return res.json({ code: 400, msg: '积分不足', data: null });
  }
  
  const result = db.transaction(() => {
    db.prepare('UPDATE member SET integral = integral - ? WHERE id = ?').run(coupon.points, memberId);
    db.prepare('INSERT INTO member_coupon (member_id, template_id, status, obtained_at) VALUES (?, ?, 1, datetime(\'now\'))').run(memberId, coupon_id);
    return { integral: user.integral - coupon.points };
  })();
  
  res.json({ code: 200, msg: '兑换成功', data: result });
});

module.exports = router;
