// 注册后诱导时序（任务卡 J26 / M18）
// 配置驱动：campaign_config 'welcome_balance'（金额/锁定分钟）；全部赠送走 wallet→balance（红线 A1）
// 锁定券形态：发放即入 balance（本就不可提），locked_until 由 reward_log 时间推导；
// 到期写 unlock 流水（幂等 biz_ref）——两条流水 lock→unlock
const wallet = require('./wallet');

const KEY = 'welcome_balance';

function engine0(db) {
  const cfg = require('./campaign-engine');
  let row = cfg.getConfig(db, KEY);
  if (!row) {
    db.prepare(`INSERT OR IGNORE INTO campaign_config (key, name, category, enabled, config, budget_total, budget_used)
                VALUES (?, '¡\$20 MXN en tu cuenta!', 'coldstart', 1, ?, 50000000, 0)`)
      .run(KEY, JSON.stringify({ amount_cents: 2000, lock_minutes: 30, urge_after_minutes: 5 }));
    row = cfg.getConfig(db, KEY);
  }
  return row;
}

/** 注册即发放（auth.js 注册成功后调用） */
function grantWelcome(db, memberId) {
  const cfg = engine0(db);
  if (!cfg || !cfg.enabled) return { granted: 0, locked_until: null };
  // once per member
  const existed = db.prepare("SELECT id FROM campaign_reward_log WHERE config_key = ? AND member_id = ? AND biz_ref LIKE 'welcome_lock:%'").get(KEY, memberId);
  if (existed) return { granted: 0, locked_until: null };
  const amount = (cfg.config && cfg.config.amount_cents) || 2000;
  const lockMin = (cfg.config && cfg.config.lock_minutes) || 30;
  const unlockAt = new Date(Date.now() + lockMin * 60000);
  db.prepare(`INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES (?, ?, NULL, datetime('now'))`).run(KEY, memberId);
  const g = require('./campaign-engine').grant(db, KEY, memberId, amount, { bizRef: `welcome_lock:${memberId}:${unlockAt.toISOString()}` });
  if (!g.ok) return { granted: 0, locked_until: null };
  return { granted: amount, locked_until: unlockAt.toISOString() };
}

/** 首充奖励（J14 已实现 first_deposit_bonus；此处暴露状态给前端） */
function firstDepositState(db, memberId) {
  const row = db.prepare("SELECT count(*) c FROM mxpay_order WHERE member_id = ? AND status = 'paid'").get(memberId).c;
  const log = db.prepare("SELECT amount FROM campaign_reward_log WHERE config_key = 'first_deposit_bonus' AND member_id = ? ORDER BY id DESC LIMIT 1").get(memberId);
  return { deposited: row > 0, boost_amount: log ? log.amount : 0 };
}

/** 时序状态（GET /api/user/onboarding_state 数据面） */
function state(db, memberId) {
  const cfg = engine0(db) || {};
  const lockMin = (cfg.config && cfg.config.lock_minutes) || 30;
  const urgeAfter = (cfg.config && cfg.config.urge_after_minutes) || 5;
  const lockLog = db.prepare("SELECT created_at, biz_ref FROM campaign_reward_log WHERE config_key = ? AND member_id = ? AND biz_ref LIKE 'welcome_lock:%' ORDER BY id DESC LIMIT 1").get(KEY, memberId);
  const unlockLog = db.prepare("SELECT id FROM campaign_reward_log WHERE config_key = ? AND member_id = ? AND biz_ref LIKE 'welcome_unlock:%'").get(KEY, memberId);
  let lockedUntil = null;
  if (lockLog && !unlockLog) {
    lockedUntil = new Date(new Date(lockLog.created_at + 'Z').getTime() + lockMin * 60000).toISOString();
    if (Date.now() > new Date(lockedUntil).getTime()) {
      // 到期：写 unlock 流水（幂等）——锁定期结束券转普通余额（本就可开盒，仅状态翻转）
      db.prepare(`INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at)
                  VALUES (?, ?, 0, 'balance', ?, datetime('now'))`)
        .run(KEY, memberId, `welcome_unlock:${memberId}`);
      lockedUntil = null;
    }
  }
  const grantAt = lockLog ? new Date(lockLog.created_at + 'Z').getTime() : 0;
  const firstOpen = db.prepare('SELECT count(*) c FROM fair_open_record WHERE member_id = ?').get(memberId).c > 0;
  const urge = !!lockLog && !!lockedUntil && Date.now() - grantAt > urgeAfter * 60000; // T+5min 未充且券仍锁定
  const fd = firstDepositState(db, memberId);
  return {
    welcome: { granted: !!lockLog, locked_until: lockedUntil },
    first_open_done: firstOpen,
    urge_recharge: urge, // T+5min 未充且锁定中
    first_deposit: fd,
    recycle_tip: true,   // 回收成功页 +5% 提示（展示开关；联动 recycle_reopen 活动）
    premium_box_hint: fd.deposited, // 首充完成 → Premium 盒入口
  };
}

module.exports = { grantWelcome, state, firstDepositState };
