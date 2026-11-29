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
  // LOOP-P P14 修正：provisional 尊重存量值（合规定稿 provisional=false 后不再被覆盖回 true）——
  // 旧实现恒 provisional=true，readiness（读原值）与 getAml（读覆盖值）判据不一致；
  // provisional 只作展示/闸门标志，出金运行时只消费 mode/阈值，行为无回归。
  if (row) { try { const stored = JSON.parse(row.value); return { ...base, ...stored, provisional: cc !== 'MX' ? stored.provisional !== false : false }; } catch { /* keep default */ } }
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

function submitKyc(db, memberId, { doc_type, full_name, image_base64 }) {
  const allowed = ['INE', 'PASSPORT', 'RESIDENCE'];
  if (!allowed.includes(doc_type) || !String(full_name || '').trim() || typeof image_base64 !== 'string') { const e = new Error('ERR_KYC_INVALID: Datos de identidad incompletos'); e.businessCode = 422; throw e; }
  const data = Buffer.from(image_base64, 'base64');
  if (data.length > 5 * 1024 * 1024 || !(data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) && !(data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47)) { const e = new Error('ERR_KYC_IMAGE_INVALID: Sube una imagen válida de tu identificación'); e.businessCode = 422; throw e; }
  const current = getKyc(db, memberId); if (current.status === 'pending' || current.status === 'approved') { const e = new Error('ERR_KYC_STATE: La solicitud ya está en revisión o aprobada'); e.businessCode = 409; throw e; }
  const dir = process.env.KYC_PRIVATE_DIR || require('path').join(__dirname, '../../private-kyc'); require('fs').mkdirSync(dir, { recursive: true }); const ref = require('crypto').randomBytes(24).toString('hex'); require('fs').writeFileSync(require('path').join(dir, ref), data, { flag: 'wx' });
  db.prepare("INSERT INTO mx_kyc (member_id,status,id_image_url,doc_type,full_name,reject_reason,created_at,updated_at) VALUES (?, 'pending', ?, ?, ?, NULL, datetime('now'),datetime('now')) ON CONFLICT(member_id) DO UPDATE SET status='pending',id_image_url=excluded.id_image_url,doc_type=excluded.doc_type,full_name=excluded.full_name,reject_reason=NULL,updated_at=datetime('now'),kyc_version=kyc_version+1,retention_until=NULL").run(memberId, ref, doc_type, String(full_name).trim()); return getKyc(db, memberId);
}
function reviewKyc(db, memberId, decision, reason, adminId) { const row=getKyc(db,memberId); if(row.status!=='pending'){const e=new Error('ERR_KYC_STATE: Solo se puede revisar una solicitud pendiente');e.businessCode=409;throw e} if(decision==='rejected'&&!String(reason||'').trim()){const e=new Error('ERR_KYC_REASON: El motivo es obligatorio');e.businessCode=422;throw e} if(!['approved','rejected'].includes(decision)){const e=new Error('ERR_KYC_DECISION: Decisión no válida');e.businessCode=422;throw e} // L41：拒绝→rejection_count+1 + 保留期限（+5 年，法律最短保留）；批准→retention_until=NULL（法定长期）
  const retention = decision === 'rejected' ? new Date(Date.now() + 5 * 365.25 * 86400000).toISOString().slice(0, 19).replace('T', ' ') : null;
  db.prepare("UPDATE mx_kyc SET status=?,reject_reason=?,reviewed_by=?,reviewed_at=datetime('now'),updated_at=datetime('now'),rejection_count=rejection_count+(?),retention_until=? WHERE member_id=? AND status='pending'").run(decision,decision==='rejected'?String(reason).trim():null,adminId,decision==='rejected'?1:0,retention,memberId); return getKyc(db,memberId); }


/** 出金打款（L05 Provider 抽象；D-J2 两步版）：mock 态同步生成（事务内直调）；
 *  real 态=网络调用（async），禁止进同步事务——由路由层事务外预创建，经 opts.payoutResult 传入回执号 */
function payout(db, cashoutRow) {
  const r = require('../services/payout').payout(db, cashoutRow);
  if (r && typeof r.then === 'function') {
    const e = new Error('ERR_PAYOUT_ASYNC_IN_TX: el pago real es una llamada de red asíncrona; debe precrearse fuera de la transacción (await real.payout en la ruta → opts.payoutResult en transition), nunca dentro de una transacción síncrona');
    e.code = 'ERR_PAYOUT_ASYNC_IN_TX';
    e.businessCode = 500;
    throw e;
  }
  return r;
}

const ALLOWED_TRANSITIONS = { review: ['approved', 'rejected'], approved: ['paid', 'rejected'], paid: [], rejected: [] };

/**
 * L26：Provider 侧生命周期记录（cashout.provider_status/provider_txn/payout_events）。
 * 业务状态机（cashout.status）不变；Provider 状态独立流转：
 *   null → accepted → processing → paid / failed / retryable（→ processing 重试）
 * 重复记录同一状态 = 幂等（不追加事件）；paid/failed 为终态（再记录同值幂等，异值拒绝）。
 * 事件追加在同一 JSON 列（[{at, from, to, note}]）——状态迁移的审计事件 + provider txn 一并落库。
 */
const PROVIDER_TRANSITIONS = {
  'null': ['accepted', 'failed'],        // 提交代付：受理（accepted）或同步拒绝（failed）
  'accepted': ['processing', 'failed', 'retryable'], // L28：网络超时/429 → retryable（可重试，非终态）
  'processing': ['paid', 'failed', 'retryable'],
  'retryable': ['processing', 'accepted'], // L28：重试回 processing；人工重试重新提交（accepted 计数递增）
  'paid': [],                            // 终态
  'failed': [],                          // 终态（失败反转资金见 L27 回调）
};

function recordProviderStatus(db, cashoutId, toStatus, { providerTxn, note } = {}) {
  // cashoutId = 数字主键 cashout.id（real.payout 拿到的 cashoutRow.id）
  const row = db.prepare('SELECT * FROM cashout WHERE id = ?').get(cashoutId);
  if (!row) { const e = new Error('El retiro no existe.'); e.businessCode = 404; throw e; }
  const from = row.provider_status || null;
  // L28 特例：accepted→accepted 是「重新提交」（人工/自动重试）——每次都要计数（追加事件），不是幂等。
  // 其余状态的重复记录保持幂等（不追加事件）。
  if (from === toStatus && toStatus !== 'accepted') return { idempotent: true, from, to: toStatus };
  if (from === toStatus && toStatus === 'accepted') {
    // 重新提交：允许并追加事件（提交计数语义），provider_txn 不变
    let evs = [];
    try { evs = row.payout_events ? JSON.parse(row.payout_events) : []; } catch { evs = []; }
    evs.push({ at: new Date().toISOString(), from: 'accepted', to: 'accepted', note: 'resubmit (retry count)', txn: providerTxn || row.provider_txn || null });
    db.prepare("UPDATE cashout SET payout_events = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(evs), row.id);
    return { idempotent: false, resubmit: true, from, to: toStatus, events: evs.length };
  }
  const allowed = PROVIDER_TRANSITIONS[String(from)] || PROVIDER_TRANSITIONS['null'];
  if (!allowed.includes(toStatus)) {
    const e = new Error(`ERR_BAD_PROVIDER_TRANSITION: ${from || 'null'} → ${toStatus} no permitida`);
    e.code = 'ERR_BAD_PROVIDER_TRANSITION';
    e.businessCode = 422;
    throw e;
  }
  let events = [];
  try { events = row.payout_events ? JSON.parse(row.payout_events) : []; } catch { events = []; }
  events.push({ at: new Date().toISOString(), from: from || 'null', to: toStatus, note: note || '', txn: providerTxn || row.provider_txn || null });
  db.prepare("UPDATE cashout SET provider_status = ?, provider_txn = COALESCE(?, provider_txn), payout_events = ?, updated_at = datetime('now') WHERE id = ?")
    .run(toStatus, providerTxn || null, JSON.stringify(events), row.id);
  return { idempotent: false, from, to: toStatus, events: events.length };
}

/** Provider 状态是否终态（paid/failed）——L27 回调反转与 L28 重试的判据 */
function providerSettled(status) {
  return status === 'paid' || status === 'failed';
}

/**
 * 状态迁移（唯一入口；非法迁移 422）
 * @param action 'approved'|'paid'|'rejected'
 * @param opts {admin_id, note, payoutResult}（real 态 paid：路由层预创建的 {spei_ref, provider, eta}）
 */
function transition(db, cashoutId, action, opts = {}) {
  const row = db.prepare('SELECT * FROM cashout WHERE cashout_id = ?').get(cashoutId);
  if (!row) { const e = new Error('El retiro no existe.'); e.businessCode = 404; throw e; }
  if (!ALLOWED_TRANSITIONS[row.status].includes(action)) {
    const e = new Error(`ERR_BAD_TRANSITION: ${row.status} → ${action} no permitida`);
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
      // D-J2 两步：real 态用路由层预创建回执（opts.payoutResult）；缺预创建直接拒绝（防无回执 paid）
      if (require('../services/payout').mode() === 'real' && !opts.payoutResult) {
        const e = new Error('ERR_PAYOUT_PRECREATE_REQUIRED: con PAYOUT_MODE=real debe precrearse el pago fuera de la transacción (await real.payout) antes del transition (evita paid sin comprobante)');
        e.code = 'ERR_PAYOUT_PRECREATE_REQUIRED';
        e.businessCode = 422;
        throw e;
      }
      const r = opts.payoutResult || payout(db, row); // mock 态事务内同步生成（现状）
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

module.exports = { getSettings, setSettings, getUma, setUma, getAml, validateClabe, getKyc, submitKyc, reviewKyc, transition, payout, ALLOWED_TRANSITIONS, recordProviderStatus, providerSettled, PROVIDER_TRANSITIONS };
