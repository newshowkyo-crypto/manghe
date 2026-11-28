/**
 * LOOP-L L68（G-100a）：轻量 metrics 单源（无依赖——counter/gauge + 标签聚合 + Prometheus exposition 文本）。
 * 标签只允许类目值（status/endpoint/platform 等短枚举），PII 形状值（手机号/CLABE/邮箱）拒绝——标签爆炸与泄漏双防。
 * /metrics 默认不暴露：METRICS_TOKEN 设置且 ?token= 匹配才可读（metrics-router）。
 */
'use strict';
const crypto = require('crypto');

const data = new Map(); // name -> Map(labelKey -> { labels, value })

// PII 形状（与 lib/audit SHAPE_RES 同口径）：手机号 10 位 / CLABE 18 位 / JWT / 邮箱
const PII_RES = [/^\d{10}$/, /^\d{18}$/, /^eyJ[A-Za-z0-9_-]+\./, /^[^\s@]+@[^\s@]+\.[^\s@]+$/];

function assertLabelSafe(name, labels) {
  for (const [k, v] of Object.entries(labels || {})) {
    if (typeof v !== 'string' || v.length > 60) throw createPiiError(name, k);
    for (const re of PII_RES) if (re.test(v)) throw createPiiError(name, k);
  }
}
function createPiiError(name, k) {
  const e = new Error(`ERR_METRIC_PII_LABEL: metric ${name} label ${k} parece PII (teléfono/CLABE/email/JWT no permitidos en etiquetas)`);
  e.code = 'ERR_METRIC_PII_LABEL';
  return e;
}

function labelKey(labels) {
  const entries = Object.entries(labels || {}).sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.map(([k, v]) => `${k}="${v}"`).join(',');
}

/** counter/gauge 通用 inc（amount 缺省 1，可为负用于 gauge） */
function inc(name, labels = {}, amount = 1) {
  assertLabelSafe(name, labels);
  if (!data.has(name)) data.set(name, new Map());
  const m = data.get(name);
  const key = labelKey(labels);
  const cur = m.get(key) || { labels, value: 0 };
  cur.value += amount;
  m.set(key, cur);
  return cur.value;
}

/** Prometheus exposition 文本（按 name 排序；无 TYPE 声明——轻量形态） */
function render() {
  const lines = [];
  for (const name of [...data.keys()].sort()) {
    const m = data.get(name);
    for (const key of [...m.keys()].sort()) {
      const { value } = m.get(key);
      lines.push(key ? `${name}{${key}} ${value}` : `${name} ${value}`);
    }
  }
  return lines.join('\n') + '\n';
}

function reset() { data.clear(); }

/** DB 快照采集：队列深度（cashout 待审）/钱包总量/KYC 待审 */
async function collectDb(db) {
  const review = db.prepare("SELECT COUNT(*) c FROM cashout WHERE status = 'review'").get().c;
  inc('cashout_queue_depth', { status: 'review' }, review);
  let wallet = { balance: 0, prize: 0 };
  try {
    wallet = db.prepare('SELECT COALESCE(SUM(balance_mx),0) balance, COALESCE(SUM(prize_cash),0) prize FROM member').get();
  } catch { /* 简表 */ }
  inc('wallet_total_minor', { pool: 'balance' }, Number(wallet.balance) || 0);
  inc('wallet_total_minor', { pool: 'prize_cash' }, Number(wallet.prize) || 0);
}

module.exports = { inc, render, reset, collectDb, labelKey };
