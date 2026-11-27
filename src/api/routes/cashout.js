// cashout 三端点（任务卡 J17 / API规格 §3）：报价 / 申请 / 流水
// 审核动作（approved/paid/rejected）由 J18 admin-mx 挂 /admin/cashout/:id/:action 调 transition
const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');
const wallet = require('../lib/wallet');
const cashoutLib = require('../lib/cashout');

const router = express.Router();

// GET /api/user/cashout_quote
router.get('/api/user/cashout_quote', authMiddleware, (req, res) => {
  const settings = cashoutLib.getSettings(getDB());
  const m = getDB().prepare('SELECT prize_cash FROM member WHERE id = ?').get(req.user.id);
  return res.json({
    code: 200, msg: 'success',
    data: {
      fee_mx: settings.fee_cents,
      min_mx: settings.min_cents,
      prize_cash: m ? m.prize_cash : 0,
      eta: '1-2h',
      note: 'Retiros vía SPEI a tu propia CLABE',
    },
  });
});

// POST /api/user/cashout
router.post('/api/user/cashout', authMiddleware, async (req, res) => {
  try {
    const db = getDB();
    const countryPolicy = require('../lib/cashout-country');
    // E12：按会员国别出金策略（fee/min/账号校验器按国；MX 既有链路逐字保留）
    const mC = db.prepare('SELECT country_code, currency_code FROM member WHERE id = ?').get(req.user.id);
    const coCountry = String((mC && mC.country_code) || 'MX').toUpperCase();
    const policy = countryPolicy.effectivePolicy(db, coCountry);
    const settings = { ...cashoutLib.getSettings(db), fee_cents: policy.fee, min_cents: policy.min };
    const { amount_mx, clabe, clabe_name } = req.body || {};
    const amount = Number(amount_mx);
    if (!Number.isInteger(amount) || amount <= 0) return res.json({ code: 400, msg: 'amount_mx debe ser un entero positivo (unidad menor de la moneda).', data: null });
    const m = db.prepare('SELECT prize_cash FROM member WHERE id = ?').get(req.user.id);
    const prizeCash = m ? m.prize_cash : 0;
    // 前置链
    if (amount < settings.min_cents) return res.json({ code: 422, msg: `ERR_MIN_CASHOUT: mínimo MX$${settings.min_cents / 100}`, data: null });
    if (amount + settings.fee_cents > prizeCash) return res.json({ code: 422, msg: 'ERR_INSUFFICIENT_PRIZE_CASH: prize_cash insuficiente (incluye comisión)', data: null });
    const acctErr = coCountry === 'MX'
      ? (cashoutLib.validateClabe(clabe, settings.clabe_check_digit) ? null : 'ERR_BAD_CLABE: la CLABE debe tener 18 posiciones y dígito verificador válido')
      : countryPolicy.validateAccount(coCountry, clabe);
    if (acctErr) return res.json({ code: 422, msg: acctErr, data: null });
    if (!clabe_name || !String(clabe_name).trim()) return res.json({ code: 422, msg: 'ERR_BAD_NAME: el nombre es obligatorio', data: null });

    // KYC 门槛（E13：MX≥MX$2,000 沿用；其他国走 aml_<cc> minor 阈值）
    const aml = cashoutLib.getAml(db, coCountry);
    const kycThreshold = aml.mode === 'minor' ? aml.kyc_threshold_minor : settings.kyc_threshold_cents;
    let kycRequired = false;
    if (amount >= kycThreshold) {
      const kyc = cashoutLib.getKyc(db, req.user.id);
      if (kyc.status !== 'approved') {
        return res.json({ code: 423, msg: 'KYC_REQUIRED: requiere verificación de identidad', data: { kyc_status: kyc.status } });
      }
      kycRequired = true;
    }

    // AML 证件照/UIF（E13：MX=LFPIORPI UMA 换算逐字保留；其他国=minor 阈值，初值 provisional 待合规复核）
    let idImageThreshold;
    let uifThreshold;
    let uma = null; // E12 修：uma_snapshot 落列引用（非 MX 国存 0）
    if (aml.mode === 'uma') {
      uma = cashoutLib.getUma(db);
      idImageThreshold = Math.floor(uma.id_image_threshold_uma * uma.uma_mxn * 100);
      uifThreshold = Math.floor(uma.uif_threshold_uma * uma.uma_mxn * 100);
    } else {
      idImageThreshold = aml.id_image_threshold_minor;
      uifThreshold = aml.uif_threshold_minor;
    }
    let uifRequired = 0;
    if (amount > idImageThreshold) {
      const kyc = cashoutLib.getKyc(db, req.user.id);
      if (!kyc.id_image_url) {
        return res.json({ code: 423, msg: 'AML_ID_IMAGE: se requiere imagen de identificación', data: { kyc_status: kyc.status } });
      }
    }
    if (amount > uifThreshold) uifRequired = 1;

    // 首提加速（J28 / v2 D#9；D06 时机修正）：申请时只判定免手续费 + 打标 first_boost，加成延后到 paid 终态发放
    let fee = settings.fee_cents;
    let firstBoost = 0;
    try {
      const boost = await require('../lib/campaigns').modules.first_cashout_boost.handler({ db, memberId: req.user.id });
      if (boost.feeWaived) fee = 0;
      if (boost.firstBoost) firstBoost = 1;
    } catch (e) { console.error('[cashout] boost:', e.message); }
    if (amount + fee > prizeCash) return res.json({ code: 422, msg: 'ERR_INSUFFICIENT_PRIZE_CASH: prize_cash insuficiente (incluye comisión)', data: null });

    // 事务：扣 prize_cash（含费）+ 建单 review
    const cashoutId = 'C' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    const tx = db.transaction(() => {
      wallet.debit(db, req.user.id, amount + fee, 'prize_cash', 'cashout', cashoutId);
      db.prepare(`INSERT INTO cashout
        (cashout_id, member_id, amount, fee, clabe, clabe_name, status, kyc_ok, uif_report_required, uma_snapshot, first_boost, country, currency, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'review', ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`)
        .run(cashoutId, req.user.id, amount, fee, clabe, String(clabe_name).trim(), kycRequired ? 1 : 0, uifRequired, aml.mode === 'uma' ? uma.uma_mxn : 0, firstBoost, coCountry, (mC && mC.currency_code) || 'MXN');
      if (uifRequired && db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mx_uif_report'").get()) db.prepare('INSERT INTO mx_uif_report (cashout_id, member_id, amount_cents, currency, country, fee_cents, clabe, clabe_name, uma_mxn, threshold_uma, threshold_cents, determination_mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(cashoutId, req.user.id, amount, (mC && mC.currency_code) || 'MXN', coCountry, fee, clabe, String(clabe_name).trim(), aml.mode === 'uma' ? uma.uma_mxn : 0, aml.mode === 'uma' ? uma.uif_threshold_uma : 0, uifThreshold, aml.mode);
      // L44：AML 风险标记（同事务）——仅 UIF 申报阈值命中时标记；admin paid 前须人工 aml_resolve
      if (uifRequired) require('../config/aml').markRisk(db, cashoutId, req.user.id, 'uif_threshold', 'Monto superior al umbral de reporte UIF — revisión obligatoria antes del pago');
    });
    tx();
    return res.json({
      code: 200, msg: 'success',
      data: { cashout_id: cashoutId, fee_mx: fee, eta: '1-2h', status: 'review' },
    });
  } catch (e) {
    if (e.businessCode) return res.json({ code: e.businessCode, msg: e.message, data: null });
    console.error('[cashout]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// KYC 用户接口：影像仅以私有引用保存，不经公开上传目录
router.get('/api/user/kyc', authMiddleware, (req, res) => { const row = cashoutLib.getKyc(getDB(), req.user.id); return res.json({ code: 200, msg: 'success', data: { status: row.status, doc_type: row.doc_type || null, full_name: row.full_name || null, reject_reason: row.reject_reason || null, reviewed_at: row.reviewed_at || null } }) })
router.post('/api/user/kyc', authMiddleware, (req, res) => { try { const row = cashoutLib.submitKyc(getDB(), req.user.id, req.body || {}); return res.json({ code: 200, msg: 'Solicitud de verificación enviada', data: { status: row.status } }) } catch (e) { return res.json({ code: e.businessCode || 422, msg: e.message, data: null }) } })


router.get('/api/user/cashout_log', authMiddleware, (req, res) => {
  const db = getDB();
  const page = Math.max(1, Number(req.query.page) || 1);
  const size = Math.min(50, Number(req.query.size) || 20);
  const rows = db.prepare(`SELECT cashout_id, amount, fee, status, clabe, spei_ref, uif_report_required, created_at, updated_at
    FROM cashout WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(req.user.id, size, (page - 1) * size);
  const total = db.prepare('SELECT count(*) c FROM cashout WHERE member_id = ?').get(req.user.id).c;
  return res.json({
    code: 200, msg: 'success',
    data: { total, page, size, items: rows.map((r) => ({ ...r, clabe_tail: String(r.clabe).slice(-4), clabe: undefined })) },
  });
});

module.exports = router;
