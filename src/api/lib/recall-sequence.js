// 追回序列三触点（任务卡 K11 / §13 / M15 / M18 T+24h 联动）
// 注册未充 T+24h 起：触点1 push+MX$20 券 → 4h 触点2 push → 4h 触点3 站内券到期提醒
const engine = require('./campaign-engine');
const push = require('../services/push');

const RECALL_KEY = 'recall_voucher';

/** 扫描：对到期未触发的触点执行（幂等：recall_touch UNIQUE(member_id, touch_no)） */
async function sweep(db) {
  const sent = [];
  // 目标：注册 ≥24h 且从未充值（paid 单=0）
  const targets = db.prepare(`SELECT id FROM member WHERE id NOT IN
    (SELECT DISTINCT member_id FROM mxpay_order WHERE status = 'paid' AND member_id IS NOT NULL)
    AND created_at <= datetime('now', '-24 hours')`).all();
  for (const t of targets) {
    const done = new Set(db.prepare('SELECT touch_no FROM recall_touch WHERE member_id = ? AND status != \'pending\'').all(t.id).map((r) => r.touch_no));
    const maxNo = Math.max(0, ...Array.from(done));
    const nextNo = maxNo + 1;
    if (nextNo > 3) continue;
    // 时间门槛：触点 n 在 T+24h + (n-1)*4h
    const dueAt = new Date(new Date(db.prepare('SELECT created_at FROM member WHERE id = ?').get(t.id).created_at.replace(' ', 'T') + 'Z').getTime() + (24 + (nextNo - 1) * 4) * 3600000);
    if (Date.now() < dueAt.getTime()) continue;
    let granted = 0;
    if (nextNo === 1) {
      // 触点1 带 MX$20 券（once/30d 频控由引擎）
      const g = engine.grant(db, RECALL_KEY, t.id, 2000, { bizRef: 'recall:' + nextNo });
      granted = g.ok ? 2000 : 0;
      if (!engine.getConfig(db, RECALL_KEY)) {
        db.prepare(`INSERT OR IGNORE INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
                    VALUES (?, 'Recupera MX\$20', 'extension', 1, '{"frequency":"once_member"}', 20000000, 0)`)
          .run(RECALL_KEY);
        const g2 = engine.grant(db, RECALL_KEY, t.id, 2000, { bizRef: 'recall:' + nextNo });
        granted = g2.ok ? 2000 : 0;
      }
    }
    const payload = nextNo === 1
      ? { title: 'Tienes un cupón de MX$20', body: 'Tu cupón vence pronto. Recarga y abre tu primera caja.' }
      : { title: 'No lo dejes para mañana', body: 'Tu primera caja te espera' };
    const r = await push.send(db, t.id, payload);
    try {
      db.prepare(`INSERT OR IGNORE INTO recall_touch (member_id, touch_no, channel, status, sent_at)
                  VALUES (?, ?, 'push', ?, datetime('now'))`).run(t.id, nextNo, r.status);
    } catch (e) { /* UNIQUE 冲突=已触发，跳过 */ }
    sent.push({ member_id: t.id, touch: nextNo, granted, push: r.status });
  }
  return sent;
}

module.exports = { sweep, RECALL_KEY };
