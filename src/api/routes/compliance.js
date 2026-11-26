/**
 * 原版 H5 compliance 路由
 * LOOP-K N22（v1.5）：年龄确认接口关停——写不存在的列 member.age_confirmed，调用即报错；
 * 本站的年龄声明在登录时完成（G-50），前端没有调用方。
 */
const express = require('express');

const router = express.Router();

router.post('/age_confirm', require('../lib/feature-retired').featureRetired);

module.exports = router;
