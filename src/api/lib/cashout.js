// cashout 状态机与校验（任务卡 J17 / M2+M10 / API规格 §3）
// 唯一现金出口：prize_cash → SPEI payout 本人 CLABE
// 红线 A1：扣减/退回均走 wallet（pool prize_cash, source cashout）；状态迁移只由本服务函数驱动
const wallet = require('./wallet');

const FEE_CENTS = 1500;      // 出金费 MX$15/笔（可被 settings 覆盖）
const MIN_CENTS = 20000;     // 最低 MX$200
const KYC_THRESHOLD = 200000; // ≥ MX$2,000 需 KYC

function getSettings(db) {
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'cashout'").get();
  if (!row) return { fee_cents: FEE_CENTS, min_cents: MIN_CENTS, kyc_threshold_cents: KYC_THRESHOLD, clabe_check_digit: true };
  try { return { fee_cents: FEE_CENTS, min_cents: MIN_CENTS, kyc_threshold_cents: KYC_THRESHOLD, clabe_check_digit: true, ...JSON.parse(row.value) }; }
  catch { return { fee_cents: FEE_CENTS, min_cents: MIN_CENTS, kyc_threshold_cents: KYC_THRESHOLD, clabe_check_digit: true }; }
}

function setSettings(db, patch) {
  const next = { ...getSettings(db), ...patch };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('cashout', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(JSON.stringify(next));
  return next;
}

// LFPIORPI（约束 B9）：UMA 值配置化（默认 2026 日值 108.57 MXN/UMA，年调）
// E13：国别 AML——MX 沿用 UMA 换算；CO=SAGRILAFT/CL=UAF/PE=SBS 直接配本币 minor 阈值（初值 provisional:true 待合规复核）
const AML_POLICY = {
  MX: { mode: 'uma' },
  CO: { mode: 'minor', kyc_threshold_minor: 4000000, id_image_threshold_minor: 8000000, uif_threshold_minor: 16000000 },
  CL: { mode: 'minor', kyc_threshold_minor: 1000000, id_image_threshold_minor: 2500000, uif_threshold_minor: 5000000 },
  PE: { mode: 'minor', kyc_threshold_minor: 200000, id_image_threshold_minor: 400000, uif_threshold_minor: 800000 },
};
function getAml(db, country) {
  const cc = String(country || 'MX').toUpperCase();
  const base = AML_POLICY[cc] || AML_POLICY.MX;
  const row = db.prepare("SELECT value FROM track_settings WHERE key = ?").get(cc === 'MX' ? 'lfpiorpi' : 'aml_' + cc.toLowerCase());
  if (row) { try { return { ...base, ...JSON.parse(row.value), provisional: cc !== 'MX' }; } catch { /* keep default */ } }
  return { ...base, provisional: cc !== 'MX' };
}
function getUma(db) {
  const row = db.prepare("SELECT value FROM track_settings WHERE key = 'lfpiorpi'").get();
  let cfg = { uma_mxn: 108.57, id_image_threshold_uma: 325, uif_threshold_uma: 645 };
  if (row) { try { cfg = { ...cfg, ...JSON.parse(row.value) }; } catch { /* keep default */ } }
  return cfg;
}

function setUma(db, patch) {
  const next = { ...getUma(db), ...patch };
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('lfpiorpi', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(JSON.stringify(next));
  return next;
}

/** CLABE 校验：18 位数字 + 模 37 校验位（可关）；CLABE 结构 3位银行+3位城市+12位账户 */
function validateClabe(clabe, checkDigitEnabled) {
  if (!/^\d{18}$/.test(String(clabe || ''))) return false;
  if (!checkDigitEnabled) return true;
  // BMEX 模 37 算法（w=3,7,1 循环；对 17 位计算校验位比对第 18 位）
  const w = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (Number(clabe[i]) * w[i % 3]) % 10;
  const check = (10 - (sum % 10)) % 10;
  return check === Number(clabe[17]);
}

function getKyc(db, memberId) {
  return db.prepare('SELECT * FROM mx_kyc WHERE member_id = ?').get(memberId) || { status: 'none', id_image_url: null };
}

/** mock payout（真实 payout 联调期替换；Provider 形状留此）——E14：按国 Provider 标识（spei_ref 字段名保留兼容） */
function payout(db, cashoutRow) {
  const suffix = Date.now().toString(36).toUpperCase() + String(cashoutRow.id % 97).padStart(2, '0');
  const byCountry = {
    MX: { prefix: 'CX', provider: 'MOCK_STP' },
    CO: { prefix: 'NEQ', provider: 'MOCK_NEQUI' },
    CL: { prefix: 'TRF', provider: 'MOCK_TRANSFERENCIA' },
    PE: { prefix: 'YAP', provider: 'MOCK_YAPE' },
  };
  const def = byCountry[String(cashoutRow.country || 'MX').toUpperCase()] || byCountry.MX;
  return { spei_ref: def.prefix + suffix, provider: def.provider, eta: '1-2h' };
}

const ALLOWED_TRANSITIONS = { review: ['approved', 'rejected'], approved: ['paid', 'rejected'], paid: [], rejected: [] };

/**
 * 状态迁移（唯一入口；非法迁移 422）
 * @param action 'approved'|'paid'|'rejected'
 * @param opts {admin_id, note}
 */
function transition(db, cashoutId, action, opts = {}) {
  const row = db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(cashoutId);
  if (!row) { const e = new Error('cashout 不存在'); e.businessCode = 404; throw e; }
  if (!ALLOWED_TRANSITIONS[row.status].includes(action)) {
    const e = new Error(`ERR_BAD_TRANSITION: ${row.status} → ${action} 不允许`);
    e.code = 'ERR_BAD_TRANSITION';
    e.businessCode = 422;
    throw e;
  }
  const tx = db.transaction(() => {
    if (action === 'rejected') {
      // 退回本金 + fee（全额回到 prize_cash；D03：专用源 cashout_refund，不再混入 recycle 回收口径）
      wallet.credit(db, row.member_id, row.amount + row.fee, 'prize_cash', 'cashout_refund', 'cashout_reject:' + row.cashout_id);
    }
    if (action === 'paid') {
      const r = payout(db, row);
      db.prepare('UPDATE cashout SET spei_ref = ? WHERE id = ?').run(r.spei_ref, row.id);
      // D06：首提加成在 paid 终态发放（申请时只打标不发钱；paid→paid 非法迁移天然幂等）
      // 失败（预算尽/停用/异常）不阻断 paid——本金支付优先
      if (row.first_boost) {
        try {
          const g = require('./campaigns/first-cashout-boost').settle(db, row);
          if (!g.ok) console.error('[cashout] first_boost settle skipped:', g.reason);
        } catch (e) { console.error('[cashout] first_boost settle:', e.message); }
      }
    }
    db.prepare(`UPDATE cashout SET status = ?, audit_admin_id = COALESCE(?, audit_admin_id),
                audit_note = COALESCE(?, audit_note), updated_at = datetime('now') WHERE id = ?`)
      .run(action, opts.admin_id || null, opts.note || null, row.id);
  });
  tx();
  return db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(cashoutId);
}

module.exports = { getSettings, setSettings, getUma, setUma, getAml, validateClabe, getKyc, transition, payout, ALLOWED_TRANSITIONS };
