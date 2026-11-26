// 风控规则引擎（任务卡 K13 / B03+M10）：三规则只读评估+告警（不阻断主流程）
const crypto = require('crypto');

function thresholds(db) {
  const def = { first_withdraw_ratio: 0.9, new_member_days: 7, same_source_limit: 3, recycle_count_24h: 15, recycle_open_ratio: 0.9 };
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'risk_rules'").get();
    if (!row) return def;
    return { ...def, ...JSON.parse(row.value) };
  } catch { return def; } // 表缺失（独立夹具）走默认
}

/** E17：按国阈值覆盖（track_settings.risk_country={"CO":{"register_threshold":2}}；缺省继承全局 riskFlagBase 阈值 3） */
function countryThresholds(db, country) {
  const cc = String(country || 'MX').toUpperCase();
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'risk_country'").get();
    if (row) {
      const ov = JSON.parse(row.value)[cc];
      if (ov) return { country: cc, ...ov };
    }
  } catch { /* 默认 */ }
  return { country: cc };
}

/** E17 新规则（默认 off，admin 可开）：同国多 IP 充值（同会员当日 ≥N 个不同 IP 充值成功） */
function ruleSameCountryMultiIp(db, memberId) {
  const th = thresholds(db);
  if (!th.same_country_multi_ip) return null;
  const n = Number(th.same_country_multi_ip) || 3;
  const cnt = db.prepare("SELECT COUNT(DISTINCT a.ip) c FROM mxpay_order o JOIN attribution a ON a.member_id = o.member_id WHERE o.member_id = ? AND o.status = 'paid' AND a.ip IS NOT NULL AND date(o.created_at) = date('now')").get(memberId).c;
  if (cnt >= n) return { rule: 'SAME_COUNTRY_MULTI_IP_DEPOSIT', severity: 'warning', detail: `distinct_ips=${cnt} >= ${n} (recargas desde varias IPs el mismo día; revisión manual)` };
  return null;
}

/** E17 新规则（默认 off）：出金请求 IP 国≠注册国 */
function ruleCrossCountryWithdraw(db, memberId, country) {
  const th = thresholds(db);
  if (!th.cross_country_withdraw) return null;
  const m = db.prepare('SELECT country_code FROM member WHERE id = ?').get(memberId);
  const regCountry = String((m && m.country_code) || 'MX').toUpperCase();
  const reqCountry = String(country || '').toUpperCase();
  if (reqCountry && regCountry && reqCountry !== regCountry) {
    return { rule: 'CROSS_COUNTRY_WITHDRAW', severity: 'warning', detail: `register=${regCountry} request_ip=${reqCountry} (la IP del retiro no coincide con el país; revisión manual)` };
  }
  return null;
}

/** 规则1：新号首提比例（注册≤7d 且 首提/净充值 > 阈值） */
function ruleFirstWithdraw(db, memberId) {
  const th = thresholds(db);
  const m = db.prepare('SELECT created_at FROM member WHERE id = ?').get(memberId);
  if (!m) return null;
  const ageDays = (Date.now() - new Date(m.created_at.replace(' ', 'T') + 'Z').getTime()) / 86400000;
  if (ageDays > th.new_member_days) return null;
  const dep = db.prepare("SELECT COALESCE(SUM(amount - bonus),0) s FROM mxpay_order WHERE member_id = ? AND status = 'paid'").get(memberId).s;
  const wd = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM cashout WHERE member_id = ? AND status IN ('review','approved','paid')").get(memberId).s;
  if (dep <= 0 || wd <= 0) return null;
  const ratio = wd / dep;
  if (ratio > th.first_withdraw_ratio) {
    return { rule: 'first_withdraw_ratio', severity: 'high', detail: `age=${ageDays.toFixed(1)}d dep=${dep} wd=${wd} ratio=${ratio.toFixed(2)}` };
  }
  return null;
}

/** 规则2：同源多号图（同 ip/device ≥N 号且有资金往来） */
function ruleSameSourceGraph(db, memberId) {
  const th = thresholds(db);
  const attr = db.prepare('SELECT ip, device_fp FROM attribution WHERE member_id = ? ORDER BY id DESC LIMIT 1').get(memberId);
  if (!attr) return null;
  const kin = db.prepare(`SELECT DISTINCT a.member_id FROM attribution a
    WHERE (a.ip = ? OR (a.device_fp = ? AND a.device_fp IS NOT NULL))
    AND a.member_id IS NOT NULL AND a.member_id != ?`).all(attr.ip, attr.device_fp, memberId);
  const funded = kin.filter((k) => {
    const dep = db.prepare("SELECT count(*) c FROM mxpay_order WHERE member_id = ? AND status = 'paid'").get(k.member_id).c;
    return dep > 0;
  });
  if (kin.length >= th.same_source_limit && funded.length >= 1) {
    return { rule: 'same_source_graph', severity: 'high', detail: `kin=${kin.length} funded=${funded.length} ip=${attr.ip} fp=${attr.device_fp}` };
  }
  return null;
}

/** 规则3：回收异常（24h 回收次数 > 阈值 或 回收/开盒比 > 阈值） */
function ruleRecycleAbnormal(db, memberId) {
  const th = thresholds(db);
  const recycles = db.prepare(`SELECT count(*) c FROM campaign_reward_log WHERE member_id = ? AND pool = 'prize_cash' AND date(created_at) >= date('now', '-1 day')`).get(memberId).c;
  void recycles;
  const recycled = db.prepare(`SELECT count(*) c FROM prize_record WHERE member_id = ? AND status = 1 AND updated_at >= datetime('now', '-1 day')`).get(memberId).c;
  const opens = db.prepare(`SELECT count(*) c FROM fair_open_record WHERE member_id = ? AND created_at >= datetime('now', '-1 day')`).get(memberId).c;
  if (recycled > th.recycle_count_24h) {
    return { rule: 'recycle_count_24h', severity: 'medium', detail: `recycled=${recycled} > ${th.recycle_count_24h}` };
  }
  if (opens >= 3 && recycled / Math.max(1, opens) > th.recycle_open_ratio) {
    return { rule: 'recycle_open_ratio', severity: 'medium', detail: `ratio=${(recycled / opens).toFixed(2)} > ${th.recycle_open_ratio}` };
  }
  return null;
}

/** 评估会员 → 告警写 risk_alert（legacy 表）；幂等（同 rule+会员+当日只写一次）
 * E17：country 可选（出金链路传请求 IP 国别触发 CROSS_COUNTRY_WITHDRAW） */
function evaluate(db, memberId, country) {
  const alerts = [];
  for (const fn of [ruleFirstWithdraw, ruleSameSourceGraph, ruleRecycleAbnormal, ruleSameCountryMultiIp, (d, m) => ruleCrossCountryWithdraw(d, m, country)]) {
    const a = fn(db, memberId);
    if (!a) continue;
    const dayKey = new Date().toISOString().slice(0, 10);
    const dup = db.prepare(`SELECT id FROM risk_alert WHERE member_id = ? AND date(created_at) = ? AND type = ?`).get(memberId, dayKey, a.rule);
    if (dup) continue;
    try {
      db.prepare(`INSERT INTO risk_alert (type, level, member_id, content, is_read, status, created_at)
                  VALUES (?, ?, ?, ?, 0, 1, datetime('now'))`)
        .run(a.rule, a.severity === 'high' ? 'critical' : 'warning', memberId, a.detail);
      alerts.push(a);
    } catch (e) { /* 表结构差异静默（legacy risk_alert schema 兼容） */ }
  }
  return alerts;
}

module.exports = { evaluate, thresholds, countryThresholds, ruleFirstWithdraw, ruleSameSourceGraph, ruleRecycleAbnormal, ruleSameCountryMultiIp, ruleCrossCountryWithdraw };
