// PWA 安装奖励（任务卡 J23 / M8+M16）
// POST /api/pwa/installed — appinstalled 事件上报：device 级一次，奖励=免费盒等额 balance（红线 A1）
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const engine = require('../lib/campaign-engine');

const router = express.Router();
const KEY = 'pwa_install';

// 配置懒建（引擎配置驱动，无硬编码金额）
function ensureConfig(db) {
  if (!engine.getConfig(db, KEY)) {
    db.prepare(`INSERT OR IGNORE INTO campaign_config
      (key, name, category, enabled, config, budget_total, budget_used)
      VALUES (?, 'Instala la app y recibe 1 caja GRATIS', 'coldstart', 1, ?, 20000000, 0)`)
      .run(KEY, JSON.stringify({ reward_cents: 500, frequency: 'once_device' }));
  }
}

router.post('/api/pwa/installed', authMiddleware, (req, res) => {
  try {
    const db = getDB();
    ensureConfig(db);
    const deviceFp = String((req.body || {}).device_fp || '');
    if (!deviceFp) return res.json({ code: 400, msg: 'device_fp es obligatorio.', data: null });
    // device 级一次（跨账号共享设备也不重复薅）
    const exists = db.prepare('SELECT id FROM campaign_participation WHERE config_key = ? AND device_fp = ?').get(KEY, deviceFp);
    if (exists) {
      return res.json({ code: 200, msg: 'success', data: { already: true } });
    }
    const cfg = engine.getConfig(db, KEY);
    const reward = (cfg.config && cfg.config.reward_cents) || 500;
    const j = engine.join(db, KEY, req.user.id, deviceFp, { frequency: null });
    if (!j.allowed) return res.json({ code: 200, msg: 'success', data: { already: true } });
    const g = engine.grant(db, KEY, req.user.id, reward, { bizRef: 'pwa:' + deviceFp });
    return res.json({ code: 200, msg: 'success', data: { already: false, granted: g.ok ? reward : 0 } });
  } catch (e) {
    console.error('[pwa/installed]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
