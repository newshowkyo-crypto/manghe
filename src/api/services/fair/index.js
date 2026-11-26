// fair 服务门面：re-export 内核 + MX 奖盘 EV 校验（任务卡 J04/M4）
// EV 红线 A2：Σ(odds_bps × value) / 10000 ≥ price（金额 MXN 整数分，odds 用 bps，Σ=10000）

const roll = require('./roll');
const lootTable = require('./loot-table');
const rtp = require('./rtp');
const guarantee = require('./guarantee');
const verify = require('./verify');

/**
 * 校验盒配置 EV（不抛错，返回结构化结果；供 J05 API 与 J18 后台保存校验共用）
 * @param {object} box { price: MXN分, items: [{odds_bps, value}] }
 * @returns {{ok:boolean, ev:number, price:number, sumBps:number, reasons:string[]}}
 */
function validateBoxEV(box) {
  const reasons = [];
  const price = Number(box && box.price);
  const items = Array.isArray(box && box.items) ? box.items : [];
  if (!Number.isFinite(price) || price <= 0) reasons.push('ERR_RTP_INPUT: price debe ser un número positivo');
  if (items.length === 0) reasons.push('ERR_EMPTY_ITEMS: la loot table no puede estar vacía');

  const sumBps = items.reduce((s, it) => s + (Number(it.odds_bps) || 0), 0);
  if (items.length > 0 && sumBps !== 10000) {
    reasons.push(`ERR_ODDS_SUM: Σodds_bps=${sumBps} debe ser exactamente 10000`);
  }

  let ev = 0;
  if (items.length > 0) {
    // Σ(odds_bps × value) / 10000，乘法后向下取整（商户利，API规格附录）
    ev = Math.floor(items.reduce((s, it) => s + (Number(it.odds_bps) || 0) * Number(it.value || 0), 0) / 10000);
  }

  const ok = reasons.length === 0 && ev >= price;
  if (reasons.length === 0 && ev < price) {
    reasons.push(`ERR_EV_BELOW_PRICE: EV=${ev} < price=${price}`);
  }
  return { ok, ev, price: Number.isFinite(price) ? price : 0, sumBps, reasons };
}

/**
 * 回购后期望校验（LOOP-K N06 / G-28(2)：纯函数，与 validateBoxEV 并列）
 * recEV = floor(Σ odds_bps × value_cents × cashout_rate_bps ÷ 10^8)；cap = floor(price × 0.95)
 * @param {object} box { price: 分, items: [{odds_bps, value_cents, cashout_rate_bps}] }
 * @returns {{ok:boolean, recycle_ev:number, cap:number, reasons:string[]}}
 */
function validateRecycleEV(box) {
  const reasons = [];
  const price = Number(box && box.price);
  const items = Array.isArray(box && box.items) ? box.items : [];
  if (!Number.isFinite(price) || price <= 0) reasons.push('ERR_RTP_INPUT: price debe ser un número positivo');
  if (items.length === 0) reasons.push('ERR_EMPTY_ITEMS: la loot table no puede estar vacía');
  const recycle_ev = Math.floor(items.reduce((s, it) => s + (Number(it.odds_bps) || 0) * (Number(it.value_cents) || 0) * (Number(it.cashout_rate_bps) || 0), 0) / 1e8);
  const cap = Number.isFinite(price) && price > 0 ? Math.floor(price * 0.95) : 0;
  if (reasons.length === 0 && recycle_ev > cap) {
    reasons.push(`ERR_RECYCLE_EV_OVER_CAP: el valor esperado tras reciclaje ${recycle_ev} supera el tope ${cap} (precio×95%)`);
  }
  return { ok: reasons.length === 0, recycle_ev, cap, reasons };
}

/** 抛错版本：后台保存事务前调用（J18），EV<price 或 Σbps≠10000 直接拒绝 */
function assertBoxValid(box) {
  const r = validateBoxEV(box);
  if (!r.ok) {
    const e = new Error(r.reasons.join('; '));
    e.code = 'ERR_EV_BELOW_PRICE';
    e.businessCode = 422;
    throw e;
  }
  return r;
}

module.exports = {
  ...roll,
  ...lootTable,
  ...rtp,
  ...guarantee,
  ...verify,
  validateBoxEV,
  validateRecycleEV,
  assertBoxValid,
};
