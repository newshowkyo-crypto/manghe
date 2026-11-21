// freebox（冷启动 #1，API规格 §12）：注册即送 1 抽（免费盒等额 balance + 定向低价盒），单设备 1 次/日
const engine = require('../campaign-engine');

async function handler(ctx) {
  const { db, memberId, deviceFp } = ctx;
  const cfg = engine.getConfig(db, 'freebox');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const j = engine.join(db, 'freebox', memberId, deviceFp, { frequency: 'daily_device' });
  if (!j.allowed) return { ok: false, reason: j.reason };
  const amount = (cfg.config && cfg.config.value_cents) || 500;
  const g = engine.grant(db, 'freebox', memberId, amount, { bizRef: 'freebox:' + deviceFp });
  return { ok: g.ok, granted: g.ok ? amount : 0, free_box_id: (cfg.config && cfg.config.box_id) || 8009 };
}

module.exports = { key: 'freebox', handler, joinable: true };
