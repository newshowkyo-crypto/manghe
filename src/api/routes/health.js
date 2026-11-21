/**
 * 健康检查路由
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

// 健康检查端点
router.get('/health', (req, res) => {
  const dbPath = process.env.DB_PATH || path.resolve(__dirname, '../../data/runtime.db');
  
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    database: {
      path: dbPath,
      exists: fs.existsSync(dbPath),
      size: fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0,
    },
    version: '1.0.0',
  };
  
  res.json(health);
});

// 就绪检查端点
router.get('/ready', (req, res) => {
  const dbPath = process.env.DB_PATH || path.resolve(__dirname, '../../data/runtime.db');
  
  if (!fs.existsSync(dbPath)) {
    return res.status(503).json({ status: 'not ready', reason: 'database not found' });
  }
  
  res.json({ status: 'ready' });
});

// 存活检查端点
router.get('/live', (req, res) => {
  res.json({ status: 'alive' });
});

module.exports = router;
