/**
 * LOOP-L L68（G-100a）：/metrics 路由——默认 404 不暴露；METRICS_TOKEN 设置且 ?token= 匹配才输出文本。
 * 挂载于 index.js（404 兜底之前）。
 */
'use strict';
const express = require('express');
const metrics = require('./metrics');

const router = express.Router();

router.get('/metrics', async (req, res) => {
  const token = process.env.METRICS_TOKEN;
  if (!token || req.query.token !== token) return res.status(404).json({ code: 404, msg: 'Not Found', data: null });
  res.set('Content-Type', 'text/plain; version=0.0.4');
  return res.send(metrics.render());
});

module.exports = router;
