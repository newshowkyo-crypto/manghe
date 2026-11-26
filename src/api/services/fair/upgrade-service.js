// Upgrade 编排（任务卡 K08 / M9 / 红线 15 守恒）
// 语义：玩家用持有奖品 A（value_basis=stake）押目标奖品 B（target ≥ 1.05×stake，公示成功率）
// 成功：失去 A 获得 B（差值=平台收益账）；失败：失去 A 获得 0（全归平台账）——mx_upgrade_record 全程可审计
const crypto = require('crypto');
const fair = require('./index');
const upgrade = require('./upgrade');
const { ensureActiveSeed, loadMxItems } = require('./open-service');

function getPrize(db, prizeId, memberId) {
  const p = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ? AND status = 0').get(prizeId, memberId);
  if (!p) { const e = new Error('El artículo no existe o ya fue procesado.'); e.businessCode = 404; throw e; }
  const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(p.goods_id);
  let mx = null;
  try { mx = bg && bg.mx_meta ? JSON.parse(bg.mx_meta) : null; } catch { mx = null; }
  if (!mx) { const e = new Error('ERR_NO_MX_META'); e.businessCode = 422; throw e; }
  // E09：价值取 prize.value_basis（开盒时已按会员币种落库；MX 行=mx.value_cents 等值，零变化）
  const valueCents = Number(p.value_basis) || Number(mx.value_cents) || 0;
  return { prize: p, valueCents };
}

function targets(db, stakeCents, country) {
  // 目标候选：价值 ≥ 1.05×stake（跨盒全池），升序取 5 档
  // E09：非 MX 按国别定价表覆盖候选价值（缺行换算兜底），返回行 mx.value_cents=会员币种
  const cc = String(country || 'MX').toUpperCase();
  const pricing = require('../../lib/pricing');
  const rows = db.prepare('SELECT id, goods_name, goods_level, mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL').all()
    .map((r) => { try { return { bg_id: r.id, name: r.goods_name, level: r.goods_level, mx: JSON.parse(r.mx_meta) }; } catch { return null; } })
    .filter(Boolean);
  if (cc !== 'MX') {
    const ov = pricing.goodsOverride(db, null, cc) || new Map();
    for (const r of rows) r.mx = { ...r.mx, value_cents: ov.has(r.bg_id) ? ov.get(r.bg_id) : pricing.convertFromMx(cc, r.mx.value_cents) };
  }
  return rows
    .filter((r) => r.mx.value_cents >= stakeCents * 1.05)
    .sort((a, b) => a.mx.value_cents - b.mx.value_cents)
    .slice(0, 5);
}

function quote(db, prizeId, memberId, targetBgId, country) {
  const { valueCents } = getPrize(db, prizeId, memberId);
  const t = targets(db, valueCents, country).find((x) => x.bg_id === targetBgId);
  if (!t) { const e = new Error('ERR_TARGET_INVALID'); e.businessCode = 422; throw e; }
  const chance = upgrade.upgradeChance(valueCents, t.mx.value_cents);
  return { stake_cents: valueCents, target_bg_id: t.bg_id, target_name: t.name, target_value_cents: t.mx.value_cents, chance_bps: Math.round(chance * 10000) };
}

/** 结算（事务）：锁定原品→roll→win 换目标品（status=0 新持有）/失败失去原品；record 落审计 */
function roll(db, memberId, prizeId, targetBgId, clientSeed, country) {
  const q = quote(db, prizeId, memberId, targetBgId, country);
  const { prize, valueCents } = getPrize(db, prizeId, memberId);
  const seed = ensureActiveSeed(db);
  const nonce = db.prepare('SELECT count(*) c FROM fair_open_record WHERE server_seed_id = ?').get(seed.id).c + 1;
  const result = upgrade.runUpgrade({ stakeUsd: valueCents / 100, targetUsd: q.target_value_cents / 100, serverSeed: seed.server_seed, clientSeed, nonce });
  const recordId = 'U' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const tx = db.transaction(() => {
    // 锁定原品（防并发，同回收模式）
    const locked = db.prepare("UPDATE prize_record SET status = 1, updated_at = datetime('now') WHERE id = ? AND member_id = ? AND status = 0").run(prize.prize_id !== undefined ? prize.prize_id : prize.id, memberId);
    if (!locked.changes) { const e = new Error('ERR_PRIZE_LOCKED'); e.businessCode = 409; throw e; }
    if (result.win) {
      // 获得目标品（status=0，value_basis=target 价值；差值=target−stake 平台收益入账审计）
      const t = targets(db, valueCents).find((x) => x.bg_id === targetBgId);
      db.prepare(`INSERT INTO prize_record
        (order_no, member_id, box_id, goods_id, goods_name, goods_level, prize_value, status, value_basis, created_at, updated_at)
        VALUES (?, ?, 0, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))`)
        .run(recordId, memberId, t.bg_id, t.name, t.level, t.mx.value_cents / 100, t.mx.value_cents);
    }
    db.prepare(`INSERT INTO mx_upgrade_record
      (record_id, member_id, stake_prize_id, stake_cents, target_bg_id, target_cents, chance_bps, ticket, win, server_seed_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(recordId, memberId, prize.id, valueCents, targetBgId, q.target_value_cents, Math.round(result.chance * 10000), result.ticket, result.win ? 1 : 0, seed.id);
    void fair;
  });
  tx();
  return { record_id: recordId, win: result.win, chance_bps: Math.round(result.chance * 10000), ticket: result.ticket };
}

module.exports = { quote, roll, getPrize, targets };
