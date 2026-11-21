// 活动注册表（任务卡 J27）：注册 9 项到引擎 + 统一钩子分发
const engine = require('../campaign-engine');
const wallet = require('../wallet');

const modules = {
  freebox: require('./freebox'),
  first_deposit_bonus: require('./first-deposit-bonus'),
  first_open_cash: require('./first-open-cash'),
  deposit_double_24h: require('./deposit-double-24h'),
  deposit_tiers: require('./deposit-tiers'),
  combo_multiplier: require('./combo-multiplier'),
  recycle_reopen: require('./recycle-reopen'),
  daily_free_box: require('./daily-free-box'),
  kol_room: require('./kol-room'),
};

for (const [key, mod] of Object.entries(modules)) {
  engine.registerHandler(key, mod.handler);
}

/** 充值回调统一分发（J14 回调入账后调用；钩子失败不回滚入账） */
async function onDepositPaid(db, memberId, netAmount, isFirstDeposit) {
  const out = [];
  for (const mod of Object.values(modules)) {
    if (typeof mod.onDepositPaid !== 'function') continue;
    try {
      const r = await mod.onDepositPaid(db, memberId, netAmount, isFirstDeposit);
      if (r && (r.ok || r.reason)) out.push({ key: mod.key, ...r });
    } catch (e) { console.error('[campaign hook]', mod.key, e.message); }
  }
  return out;
}

/** 开盒统一分发（fair open 成功后调用） */
async function onOpen(db, memberId, count, results, boxPriceCents, boxId) {
  const out = [];
  for (const mod of Object.values(modules)) {
    if (typeof mod.onOpen !== 'function') continue;
    try {
      const r = await mod.onOpen(db, memberId, count, results, boxPriceCents, boxId);
      if (r && (r.ok || r.reason)) out.push({ key: mod.key, ...r });
    } catch (e) { console.error('[campaign hook]', mod.key, e.message); }
  }
  return out;
}

/** 首开钩子（fair open 检测首单后调用） */
async function onFirstOpen(db, memberId) {
  const mod = modules.first_open_cash;
  try { return await mod.onFirstOpen(db, memberId); } catch (e) { console.error('[campaign hook]', e.message); return null; }
}

/** 用户视角活动列表（GET /api/campaign/list 数据面） */
function listForUser(db, memberId) {
  const keys = Object.keys(modules);
  return keys.map((key) => {
    const cfg = engine.getConfig(db, key);
    const claimed = db.prepare('SELECT id FROM campaign_reward_log WHERE config_key = ? AND member_id = ?').get(key, memberId);
    return {
      key,
      name: cfg ? cfg.name : key,
      category: cfg ? cfg.category : null,
      enabled: engine.isEnabled(db, key),
      joined: !!claimed,
    };
  });
}

module.exports = { modules, onDepositPaid, onOpen, onFirstOpen, listForUser, wallet };
