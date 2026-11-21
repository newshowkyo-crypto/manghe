// combo_multiplier（常驻 #2）：单次连开 3/5/10 → 第 3/5/10 抽奖励加成（加成后的透明角标由 H5 BoxOdds 展示）
// 钩子：fair open 成功后调 onOpen(count, results)
const engine = require('../campaign-engine');

const COMBO_INDEX = { 3: 2, 5: 4, 10: 9 }; // 第 N 抽（0 基）

async function handler(ctx) {
  const { db, memberId, count, results } = ctx;
  const cfg = engine.getConfig(db, 'combo_multiplier');
  if (!cfg || !cfg.enabled) return { ok: false, reason: 'disabled' };
  const boostBps = (cfg.config && cfg.config.boost_bps) || 200;
  const granted = [];
  for (const [n, idx] of Object.entries(COMBO_INDEX)) {
    if (Number(count) >= Number(n) && results[idx]) {
      const bonus = Math.floor(((results[idx].value_cents || 0) * boostBps) / 10000);
      if (bonus > 0) {
        const g = engine.grant(db, 'combo_multiplier', memberId, bonus, { bizRef: `combo:${n}` });
        if (g.ok) granted.push({ draw: Number(n), bonus });
      }
    }
  }
  return { ok: granted.length > 0, granted };
}

/** 开盒钩子（连开批次结束调用） */
async function onOpen(db, memberId, count, results) {
  return handler({ db, memberId, count, results });
}

module.exports = { key: 'combo_multiplier', handler, joinable: false, onOpen };
