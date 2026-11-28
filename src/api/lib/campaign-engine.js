// ROAS 活动引擎（任务卡 J11 / M14+M19）
// 配置驱动铁律：任何金额/比例/时段/上限一律读 campaign_config.config JSON，禁止硬编码
// 红线 A1：grant 只允许 pool='balance'；预算封顶：budget_used ≥ budget_total 自动停
const wallet = require('./wallet');
const HANDLERS = {};

function registerHandler(key, fn) {
  HANDLERS[key] = fn;
}

// 示例 noop handler（验证机制；真实实现 J27/J28 注册覆盖）
registerHandler('__noop_demo', async () => ({ ok: true, noop: true }));
registerHandler('freebox', async (ctx) => ({ ok: true, noop: true, member_id: ctx.member_id }));

function getConfigRow(db, key) {
  return db.prepare('SELECT * FROM campaign_config WHERE key = ?').get(key) || null;
}

function getConfig(db, key) {
  const row = getConfigRow(db, key);
  if (!row) return null;
  let cfg = {};
  try { cfg = JSON.parse(row.config || '{}'); } catch { cfg = {}; }
  return { ...row, config: cfg };
}

function setConfig(db, key, patch) {
  const row = getConfigRow(db, key);
  if (!row) return null;
  let cfg = {};
  try { cfg = JSON.parse(row.config || '{}'); } catch { cfg = {}; }
  const merged = { ...patch };
  const nextCfg = merged.config !== undefined ? { ...cfg, ...merged.config } : cfg;
  delete merged.config;
  // L58（G-90d）：显式传 null = 清空该字段（停用动作/撤窗）；未传（undefined）= 保持原值。
  // COALESCE(?, x) 无法区分「未传」与「清空」——三态以 CASE isnull 标记位表达。
  const pick = (v) => (v === undefined ? null : 1); // 1 = 本字段被触碰
  db.prepare(`UPDATE campaign_config SET
    name = CASE WHEN ? THEN ? ELSE name END, category = CASE WHEN ? THEN ? ELSE category END,
    enabled = COALESCE(?, enabled),
    config = ?, budget_total = CASE WHEN ? THEN ? ELSE budget_total END,
    start_at = CASE WHEN ? THEN ? ELSE start_at END,
    end_at = CASE WHEN ? THEN ? ELSE end_at END, updated_at = datetime('now')
    WHERE key = ?`)
    .run(
      pick(merged.name), merged.name ?? null,
      pick(merged.category), merged.category ?? null,
      merged.enabled === undefined ? null : (merged.enabled ? 1 : 0),
      JSON.stringify(nextCfg),
      pick(merged.budget_total), merged.budget_total ?? null,
      pick(merged.start_at), merged.start_at === undefined ? null : String(merged.start_at ?? ''),
      pick(merged.end_at), merged.end_at === undefined ? null : String(merged.end_at ?? ''),
      key,
    );
  return getConfig(db, key);
}

/** 开关 + 时间窗 + 预算三重判定 */
function isEnabled(db, key, now = new Date()) {
  const c = getConfig(db, key);
  if (!c || !c.enabled) return false;
  if (c.start_at && now < new Date(c.start_at + 'Z')) return false;
  if (c.end_at && now > new Date(c.end_at + 'Z')) return false;
  if (c.budget_total > 0 && c.budget_used >= c.budget_total) return false;
  return true;
}

function budgetLeft(db, key) {
  const c = getConfig(db, key);
  if (!c) return 0;
  if (!c.budget_total || c.budget_total <= 0) return Infinity; // 0 = 不封顶
  return Math.max(0, c.budget_total - c.budget_used);
}

/**
 * 参与登记 + 频控
 * @param opts.frequency 'daily_device'（免费类：单设备 1 次/日）| 'daily_member' | 'once_member' | null
 * @returns {allowed: bool, reason?}
 */
function join(db, key, memberId, deviceFp, opts = {}) {
  const cfg = opts;
  const frequency = cfg.frequency || (getConfig(db, key) || {}).config?.frequency || null;
  const now = new Date();
  const dayStart = now.toISOString().slice(0, 10);
  if (frequency === 'daily_device' && deviceFp) {
    const cnt = db.prepare("SELECT count(*) c FROM campaign_participation WHERE config_key = ? AND device_fp = ? AND joined_at >= ?")
      .get(key, deviceFp, dayStart).c;
    if (cnt >= 1) return { allowed: false, reason: 'daily_device_limit' };
  }
  if (frequency === 'daily_member' && memberId) {
    const cnt = db.prepare("SELECT count(*) c FROM campaign_participation WHERE config_key = ? AND member_id = ? AND joined_at >= ?")
      .get(key, memberId, dayStart).c;
    if (cnt >= 1) return { allowed: false, reason: 'daily_member_limit' };
  }
  if (frequency === 'once_member' && memberId) {
    const cnt = db.prepare('SELECT count(*) c FROM campaign_participation WHERE config_key = ? AND member_id = ?')
      .get(key, memberId).c;
    if (cnt >= 1) return { allowed: false, reason: 'once_member_limit' };
  }
  db.prepare("INSERT INTO campaign_participation (config_key, member_id, device_fp, joined_at) VALUES (?, ?, ?, datetime('now'))")
    .run(key, memberId || null, deviceFp || null);
  return { allowed: true };
}

/**
 * 发放（唯一出口）：只入 balance（红线 A1）+ 流水 + 预算累计；超支自动停
 * @returns {ok, granted?, reason?}
 */
function grant(db, key, memberId, amount, opts = {}) {
  const c = getConfig(db, key);
  if (!c) return { ok: false, reason: 'no_config' };
  if (opts.pool && opts.pool !== 'balance') return { ok: false, reason: 'FORBIDDEN_POOL: solo se permite balance (línea roja A1)' };
  if (!isEnabled(db, key)) return { ok: false, reason: 'disabled_or_budget' };
  // E10：国别金额覆盖（config.amounts_by_country={CO:6000,...}；无配置=现值全国家通用）
  let grantAmount = amount;
  const byCountry = c.config && c.config.amounts_by_country;
  if (opts.country && byCountry && Object.prototype.hasOwnProperty.call(byCountry, opts.country)) {
    grantAmount = byCountry[opts.country];
  }
  const left = budgetLeft(db, key);
  if (left !== Infinity && grantAmount > left) {
    // 预算耗尽 → 自动停（运营红线：EV 失控防护）
    db.prepare("UPDATE campaign_config SET enabled = 0, updated_at = datetime('now') WHERE key = ?").run(key);
    return { ok: false, reason: 'budget_exhausted_auto_stopped' };
  }
  const tx = db.transaction(() => {
    // pool: balance —— 活动赠送只进不可提池（红线 A1）；wallet 唯一入口（J15）
    wallet.credit(db, memberId, grantAmount, 'balance', 'campaign_grant', key);
    db.prepare("UPDATE campaign_config SET budget_used = budget_used + ?, updated_at = datetime('now') WHERE key = ?").run(grantAmount, key);
    // L58（G-90d）：打满即停——发放后预算恰好用尽也自动停用（isEnabled 下一请求必拒，但 enabled 落 0 让后台报表如实）
    const after = getConfig(db, key);
    if (after.budget_total > 0 && after.budget_used >= after.budget_total) {
      db.prepare("UPDATE campaign_config SET enabled = 0, updated_at = datetime('now') WHERE key = ?").run(key);
    }
    db.prepare("INSERT INTO campaign_reward_log (config_key, member_id, amount, pool, biz_ref, created_at) VALUES (?, ?, ?, 'balance', ?, datetime('now'))")
      .run(key, memberId, grantAmount, opts.bizRef || null);
  });
  tx();
  return { ok: true, granted: grantAmount };
}

/** 当日该活动已发总额（贴纸/榜单用） */
function rewardToday(db, key) {
  return db.prepare("SELECT COALESCE(SUM(amount), 0) s FROM campaign_reward_log WHERE config_key = ? AND date(created_at) = date('now')").get(key).s;
}

module.exports = { isEnabled, getConfig, setConfig, budgetLeft, join, grant, rewardToday, registerHandler, HANDLERS };
