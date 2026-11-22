// 三级代理裂变佣金（任务卡 J10 / M12 / API规格 §10）
// 佣金 = 下级净充值 × 层级费率（默认 L1 30% / L2 10% / L3 5%，track_settings.agency 可配）
// 红线 A1 兼容：佣金冻结期不入账，解锁时才入 balance（不可提池）——绝不入 prize_cash
// 防薅：同 IP/同 device_fp 当日注册 ≥3 账号 → 该新号的佣金 cancelled（riskFlag 初筛）
const { riskFlagBase } = require('./attribution');
const wallet = require('./wallet');

const AGENCY_KEY = 'agency';

function defaultConfig() {
  return {
    rates_bps: { L1: 3000, L2: 1000, L3: 500 },
    freeze_hours: 24,
    risk_register_threshold: 3, // 同源当日注册数阈值
  };
}

function getConfig(db) {
  const row = db.prepare('SELECT value FROM track_settings WHERE key = ?').get(AGENCY_KEY);
  if (!row) return defaultConfig();
  try { return { ...defaultConfig(), ...JSON.parse(row.value) }; } catch { return defaultConfig(); }
}

function setConfig(db, patch) {
  const next = { ...getConfig(db), ...patch };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(AGENCY_KEY, JSON.stringify(next));
  return next;
}

/** 解析 ref_code：KOL 码优先，其次会员邀请码；返回 parent member 行或 null */
function resolveReferrer(db, refCode) {
  if (!refCode) return null;
  const kol = db.prepare("SELECT * FROM kol_code WHERE code = ? AND status = 'active'").get(refCode);
  if (kol && kol.owner_member_id) {
    const m = db.prepare('SELECT id, invite_code, status FROM member WHERE id = ?').get(kol.owner_member_id);
    if (m && m.status === 1) return m;
  }
  const inviter = db.prepare('SELECT id, invite_code, status FROM member WHERE invite_code = ?').get(refCode);
  if (inviter && inviter.status === 1) return inviter;
  return null;
}

/**
 * 注册绑定（环检测：父链中不得含本人；本人不得自成上级）
 * @returns {bound:bool, parent_id, level, path, reason?}
 */
function bindRelation(db, memberId, refCode) {
  const existing = db.prepare('SELECT * FROM agency_relation WHERE member_id = ?').get(memberId);
  if (existing) return { bound: false, reason: 'already_bound', parent_id: existing.parent_id, level: existing.level, path: existing.path };

  const parent = resolveReferrer(db, refCode);
  if (!parent) return { bound: false, reason: 'no_referrer' };
  if (parent.id === memberId) return { bound: false, reason: 'self_ref' };

  const parentRel = db.prepare('SELECT * FROM agency_relation WHERE member_id = ?').get(parent.id);
  if (parentRel && parentRel.path && parentRel.path.split('/').map(Number).includes(memberId)) {
    return { bound: false, reason: 'cycle_detected' };
  }

  const parentPath = parentRel ? parentRel.path : String(parent.id);
  const path = `${parentPath}/${memberId}`;
  const level = parentRel ? Math.min(parentRel.level + 1, 3) : 1;
  db.prepare("INSERT INTO agency_relation (member_id, parent_id, level, path, created_at) VALUES (?, ?, ?, ?, datetime('now'))")
    .run(memberId, parent.id, level, path);
  return { bound: true, parent_id: parent.id, level, path };
}

/** 上溯链（距本人最近的上级在前）：[L1 上级, L2 上级, L3 上级] 的 member id */
function uplineIds(db, memberId) {
  const rel = db.prepare('SELECT * FROM agency_relation WHERE member_id = ?').get(memberId);
  if (!rel || !rel.path) return [];
  const chain = rel.path.split('/').map(Number).filter((id) => id !== memberId);
  return chain.reverse().slice(0, 3); // 最近 → 最远，对应 L1/L2/L3
}

/** 防薅初筛：同 ip/device_fp 当日注册 ≥ 阈值 → flagged */
function riskFlag(db, memberId) {
  const attr = db.prepare('SELECT ip, device_fp FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(memberId);
  if (!attr) return { flagged: false, reason: null };
  const cfg = getConfig(db);
  const { ipCount, deviceCount } = riskFlagBase(db, { ip: attr.ip, deviceFp: attr.device_fp });
  if (ipCount >= cfg.risk_register_threshold || deviceCount >= cfg.risk_register_threshold) {
    return { flagged: true, reason: `same_source_registers:${ipCount >= cfg.risk_register_threshold ? 'ip=' + ipCount : 'device=' + deviceCount}` };
  }
  return { flagged: false, reason: null };
}

/**
 * 充值入账钩子（J14 调用）：按净额给 3 级上级记 frozen 佣金；被标记账号的佣金直接 cancelled
 * @param netAmount 净充值（MXN 分，扣赠送后）
 */
function onNetDeposit(db, memberId, netAmount, currency) {
  if (!netAmount || netAmount <= 0) return [];
  // E10：佣金按下级充值币种记账（bps 不变；跨币解冻时按 seed 汇率折上级币种 floor）
  const cur = String(currency || 'MXN').toUpperCase();
  const cfg = getConfig(db);
  const flagged = riskFlag(db, memberId);
  const uplines = uplineIds(db, memberId);
  const rows = [];
  uplines.forEach((upId, i) => {
    const rateBps = cfg.rates_bps[`L${i + 1}`] || 0;
    if (!rateBps) return;
    const commission = Math.floor((netAmount * rateBps) / 10000); // 商户利：向下取整
    const status = flagged.flagged ? 'cancelled' : 'frozen';
    const info = db.prepare(`INSERT INTO commission_ledger_mx
      (member_id, from_member_id, base_amount, rate_bps, commission, status, unfreeze_at, cancel_reason, currency, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(upId, memberId, netAmount, rateBps, commission, status,
        status === 'frozen' ? new Date(Date.now() + cfg.freeze_hours * 3600 * 1000).toISOString() : null,
        flagged.flagged ? flagged.reason : null, cur);
    rows.push({ id: info.lastInsertRowid, member_id: upId, level: i + 1, rate_bps: rateBps, commission, status });
  });
  return rows;
}

/**
 * 解冻到期佣金 → 入 balance（pool: balance，J15 wallet 收编点）
 * @returns {settled: n, credited: 分}
 */
function unlockDue(db) {
  let settledCount = 0;
  let credited = 0;
  // D05：SELECT 移入事务（读写一致）+ UPDATE 带 status='frozen' 乐观锁（防重入双发）
  const tx = db.transaction(() => {
    const due = db.prepare("SELECT id, member_id, commission, currency FROM commission_ledger_mx WHERE status = 'frozen' AND unfreeze_at IS NOT NULL AND unfreeze_at <= ?")
      .all(new Date().toISOString());
    for (const row of due) {
      // E10：跨币解冻——台账币种≠会员币种时按 seed 汇率折算 floor（汇率只此一处进结算，口径见 D-E4 备注：
      // 佣金跨币结算允许用参考汇率，误差平台吸收；amounts 单位=各自 minor）
      let amount = row.commission;
      const ledgerCur = String(row.currency || 'MXN').toUpperCase();
      const m = db.prepare('SELECT currency_code FROM member WHERE id = ?').get(row.member_id);
      const memberCur = String((m && m.currency_code) || 'MXN').toUpperCase();
      if (ledgerCur !== memberCur) amount = convertCurrency(db, ledgerCur, memberCur, row.commission);
      // pool: balance —— 佣金属赠送类，只进不可提池（红线 A1）；wallet 唯一入口（J15）
      wallet.credit(db, row.member_id, amount, 'balance', 'commission', 'commission_' + row.id);
      db.prepare("UPDATE commission_ledger_mx SET status = 'settled' WHERE id = ? AND status = 'frozen'").run(row.id);
      settledCount++;
      credited += amount;
    }
  });
  tx();
  return { settled: settledCount, credited };
}

/** 台账币 minor → 会员币 minor（seed 汇率；无汇率行=1:1 兜底并记日志，防挂死） */
function convertCurrency(db, fromCur, toCur, minor) {
  const fx = require('../services/fx-sync').fx;
  const fromUsd = fx.latest(db, fromCur);
  const toUsd = fx.latest(db, toCur);
  if (!fromUsd || !toUsd) { console.error('[commission-unlock] fx_missing', fromCur, '->', toCur); return minor; }
  const currency = require('./currency');
  const usd = currency.toMajor(fromCur, minor) / fromUsd;
  return Math.floor(usd * toUsd * (currency.CURRENCIES[toCur].minor === 0 ? 1 : 100));
}

module.exports = { bindRelation, onNetDeposit, unlockDue, riskFlag, uplineIds, resolveReferrer, getConfig, setConfig };
