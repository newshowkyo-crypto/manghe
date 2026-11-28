const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// 配置首页
router.get('/index', (req, res) => {
  res.json({ code: 200, msg: 'success', data: { message: 'Config API' } });
});

// 系统配置（N49 / G-82：只返回白名单内的公开键——lib/public-config.js）
router.get('/system', (req, res) => {
  const db = getDB();
  const { isPublicConfigKey } = require('../lib/public-config');
  const configs = db.prepare('SELECT key, value FROM sys_config').all();

  const data = {};
  configs.forEach(c => {
    if (isPublicConfigKey(c.key)) data[c.key] = c.value;
  });

  res.json({ code: 200, data });
});

// 协议
router.get('/agreement/:type', (req, res) => {
  const db = getDB();
  const agreement = db.prepare('SELECT * FROM agreement WHERE type = ?').get(req.params.type);
  
  if (!agreement) {
    return res.json({ code: 404, msg: 'El documento no existe.' });
  }
  
  res.json({ code: 200, data: agreement });
});

// R6-P1-02: 爬塔配置
router.get('/tower', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  // 查询 tower_level 表，获取所有塔层配置
  const levels = db.prepare(`
    SELECT tl.*, bb.title as box_name, bb.image as box_image, bb.price as box_price
    FROM tower_level tl
    LEFT JOIN blind_box bb ON tl.blind_box_id = bb.id
    ORDER BY tl.level_no ASC
  `).all();
  
  // 查询每个塔层的商品池
  const result = levels.map(level => {
    // blind_box_goods 表直接包含 goods_name 和 goods_image，没有 goods_id
    const goods = db.prepare(`
      SELECT bbg.*, bbg.goods_name as name, bbg.goods_image as cover_image
      FROM blind_box_goods bbg
      WHERE bbg.box_id = ? AND bbg.status = 1
    `).all(level.blind_box_id);
    
    return {
      ...level,
      goods,
      goods_count: goods.length,
    };
  });
  
  res.json({ code: 200, msg: 'success', data: result });
});

// R6-P1-02: 福利池配置
router.get('/welfare_pool', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  const { page = 1, limit = 200 } = req.query;
  
  const pools = db.prepare(`
    SELECT wp.*, bb.title as box_name, bb.image as box_image, bb.price as box_price
    FROM welfare_pool wp
    LEFT JOIN blind_box bb ON wp.box_id = bb.id
    WHERE wp.status = 1
    ORDER BY wp.id ASC
    LIMIT ? OFFSET ?
  `).all(limit, (page - 1) * limit);
  
  // 查询每个福利池的商品
  const result = pools.map(pool => {
    // blind_box_goods 表直接包含 goods_name 和 goods_image，没有 goods_id
    const goods = db.prepare(`
      SELECT bbg.*, bbg.goods_name as name, bbg.goods_image as cover_image
      FROM blind_box_goods bbg
      WHERE bbg.box_id = ? AND bbg.status = 1
    `).all(pool.box_id);
    
    return {
      ...pool,
      goods,
      goods_count: goods.length,
    };
  });
  
  res.json({ code: 200, msg: 'success', data: { list: result, config: {} } });
});

// H02：banner 配置（匿名；track_settings.banner_config JSON，无配置返回空数组——H5 静态兜底）
// L53（G-88）：启停窗过滤——enabled=0 / start_at 未到 / end_at 已过 的条目不下发（保存即生效，无缓存滞后）
router.get('/banners', (req, res) => {
  try {
    const db = getDB();
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'banner_config'").get();
    let banners = [];
    if (row) { try { banners = JSON.parse(row.value) || []; } catch { banners = []; } }
    const now = Date.now();
    const inWindow = (b) => {
      if (b.enabled === 0 || b.enabled === false) return false;
      try {
        if (b.start_at && new Date(b.start_at).getTime() > now) return false;
        if (b.end_at && new Date(b.end_at).getTime() < now) return false;
      } catch { /* 非法时间串视为无窗 */ }
      return true;
    };
    banners = banners.filter((b) => b && b.url && inWindow(b)).sort((a, b) => (a.sort || 0) - (b.sort || 0));
    let ratio = '16 / 9';
    try {
      const cfg = db.prepare("SELECT value FROM sys_config WHERE key = 'banner_ratio'").get();
      if (cfg && typeof cfg.value === 'string' && /^\s*([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})\s*$/.test(cfg.value)) ratio = cfg.value.trim();
    } catch { /* sys_config 表不存在：保持缺省 */ }
    return res.json({ code: 200, msg: 'success', data: { banners, ratio } });
  } catch (e) {
    return res.json({ code: 200, msg: 'success', data: { banners: [] } }); // 兜底：H5 落静态默认
  }
});

module.exports = router;
