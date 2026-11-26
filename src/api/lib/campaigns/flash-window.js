// 随机闪电窗（任务卡 K16 / M22-C）：每日 3-6 个 60-120s 窗（日期 seed 确定性，不预告精确时刻）
// 窗内开盒加成 ×2（engine grant flash_boost，公示角标配合 BoxOdds）；push 触达复用 K11
const crypto = require('crypto');
const push = require('../../services/push');

const COUNT_MIN = 3, COUNT_MAX = 6, LEN_MIN = 60, LEN_MAX = 120;

function dayWindows(db, dateStr) {
  const cfg = require('../campaign-engine').getConfig(db, 'flash_boost');
  const count = (cfg && cfg.config && cfg.config.windows_per_day) || 0;
  if (!count) return [];
  const n = Math.max(COUNT_MIN, Math.min(COUNT_MAX, count));
  const seed = crypto.createHash('sha256').update('flash-' + dateStr).digest();
  const windows = [];
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    const startHour = Math.floor((i * 24) / n) + (seed[i] % 2);
    const startSec = startHour * 3600 + (seed[(i + 3) % 32] % 3600);
    const len = LEN_MIN + (seed[(i + 7) % 32] % (LEN_MAX - LEN_MIN + 1));
    windows.push({ start: startSec, len });
    cursor += len;
  }
  void cursor;
  return windows;
}

function activeWindow(db, now = new Date()) {
  const dateStr = now.toISOString().slice(0, 10);
  const dayStart = new Date(dateStr + 'T00:00:00Z').getTime();
  const nowSec = Math.floor((now.getTime() - dayStart) / 1000);
  const wins = dayWindows(db, dateStr);
  for (const w of wins) {
    if (nowSec >= w.start && nowSec < w.start + w.len) {
      return { active: true, remain_seconds: w.start + w.len - nowSec };
    }
  }
  return { active: false, remain_seconds: 0 };
}

/** 窗内开盒加成：bonus = 盒价（×2 语义=等额返奖）一次/窗/人（frequency 引擎裁） */
function ensureCfg(db) {
  const e0 = require('../campaign-engine');
  if (!e0.getConfig(db, 'flash_boost')) {
    db.prepare().run();
  }
}

function onOpen(db, memberId, boxPriceCents, windowActive) {
  ensureCfg(db);
  if (!windowActive) return { ok: false, reason: 'not_active' };
  const g = require('../campaign-engine').grant(db, 'flash_boost', memberId, boxPriceCents, { bizRef: 'flash' });
  return { ok: g.ok, granted: g.ok ? boxPriceCents : 0 };
}

/** 窗开推送（每小时 sweep 检查窗开→push 订阅者） */
async function sweepNotify(db) {
  const a = activeWindow(db);
  if (!a.active) return 0;
  const subs = db.prepare('SELECT DISTINCT member_id FROM push_subscription').all();
  let n = 0;
  for (const s of subs.slice(0, 200)) {
    await push.send(db, s.member_id, { title: 'Bonus por apertura activo', body: 'Por tiempo limitado recibes una bonificación en tu saldo de compra al abrir tu caja. Abre ahora.' });
    n++;
  }
  return n;
}

module.exports = { dayWindows, activeWindow, onOpen, sweepNotify, COUNT_MIN, COUNT_MAX, ensureCfg };
