/**
 * 原版 H5 integral_points_coupon 路由
 * 覆盖 integral_points_coupon 组全部端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 积分优惠券详情 ====================
router.get('/detail', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 U13

// ==================== 积分优惠券列表 ====================
router.get('/index', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 U13

// ==================== 积分兑换优惠券 ====================
router.post('/exchange', require('../lib/feature-retired').featureRetired); // LOOP-K N02：积分兑换写冻结字段，G-22 关停


module.exports = router;
