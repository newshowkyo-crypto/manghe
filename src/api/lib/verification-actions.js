/**
 * LOOP-P P22：验证动作与 evidence——只在用户显式点击后执行的本地验证面。
 *
 * 动作白名单（ACTIONS）：provider_health（分组 dry-run）/ channels_health（通道 dry-run）/
 * fx_check（FX_URL 形状检查）/ cert_check（TLS 资料状态）/ config_audit（盘点状态摘要）。
 * 全部本地形状检查——零真实网络请求（真实联调属 G1–G9 闸门）。
 *
 * 真实动作面（real_payment / real_payout 等）：恒 executed=false + blocked=true——显示
 * 计划金额上限（≤200 MXN）、目标、回滚方案与授权状态（指向 gate-authorizations.json），
 * 供 UI 展示「将要做什么」，但执行必须走用户手签授权后的部署层流程。
 *
 * evidence：每次验证落 admin_audit_log（verification_run）+ track_settings.verification_evidence
 * （最近 50 条滚动），全部脱敏（不含凭证明文）。
 */
'use strict';

const ACTIONS = ['provider_health', 'channels_health', 'fx_check', 'cert_check', 'config_audit',
  'real_payment', 'real_payout', 'real_sms', 'real_shipping', 'real_capi'];

const REAL_ACTIONS = new Set(['real_payment', 'real_payout', 'real_sms', 'real_shipping', 'real_capi']);

const REAL_ACTION_INFO = {
  real_payment: { plan: 'cobro real ≤200 MXN → reembolso total → 1 guía Skydropx', amount_limit_mxn: 200, rollback: 'reembolso total + revertir ruta PSP a mock' },
  real_payout: { plan: 'retiro real ≤200 MXN (CLABE de prueba SPEI) → avance de payout_events', amount_limit_mxn: 200, rollback: 'congelar cola de retiros + recuperación manual de lo pagado' },
  real_sms: { plan: '1 SMS real (login por código)', amount_limit_mxn: null, rollback: 'revertir SMS_PROVIDER=mock' },
  real_shipping: { plan: '1 guía real Skydropx/Estafeta → seguimiento', amount_limit_mxn: null, rollback: 'revertir TPL_MODE=mock' },
  real_capi: { plan: '1 evento real Meta/TikTok (track_mock=false)', amount_limit_mxn: null, rollback: 'revertir track_mock=true' },
};

function appendEvidence(db, entry) {
  db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('verification_evidence', ?, datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(JSON.stringify(entry.list));
}

function readEvidence(db) {
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'verification_evidence'").get();
    return row ? JSON.parse(row.value) : [];
  } catch { return []; }
}

/** 核心入口：runVerification(env, db, action, params) → 结果对象（无明文） */
function runVerification(env, db, action, params = {}) {
  const e = env || process.env;
  if (!ACTIONS.includes(action)) {
    const err = new Error('ERR_ACTION_UNKNOWN: acción fuera de catálogo → ' + action);
    err.code = 'ERR_ACTION_UNKNOWN';
    throw err;
  }
  let result;
  if (REAL_ACTIONS.has(action)) {
    // 真实动作：只展示计划与授权状态，永不执行
    const info = REAL_ACTION_INFO[action];
    result = {
      action, executed: false, blocked: true, mode: 'real-action-blocked',
      info: { ...info, authorization: 'requiere firma manual de gate-authorizations.json (G1–G9); este panel no ejecuta acciones reales' },
    };
  } else {
    const pg = require('./provider-groups');
    const cg = require('./channel-groups');
    if (action === 'provider_health') {
      const out = pg.dryRunGroup(e, db, String(params.group || ''));
      result = { action, mode: 'dry-run', ok: out.ok, active: out.active, mock: out.mock, checks: out.checks, missing: out.missing, format_errors: out.format_errors };
      if (out.active === false && out.ok === false && !out.missing.length) result.missing = [];
    } else if (action === 'channels_health') {
      const out = cg.dryRunChannel(e, db, String(params.channel || 'sms'));
      result = { action, mode: 'dry-run', ok: out.ok, errors: out.errors, groups: out.groups };
    } else if (action === 'fx_check') {
      const url = String(e.FX_URL || '');
      const ok = /^https?:\/\/[^\s]+$/i.test(url);
      result = { action, mode: 'dry-run', ok, fx_url_present: !!url, note: ok ? 'FX_URL con formato válido (sin fetch real)' : 'FX_URL sin configurar o formato inválido' };
    } else if (action === 'cert_check') {
      let tls = { uploaded: false };
      if (db) {
        try {
          const row = db.prepare("SELECT value FROM track_settings WHERE key = 'tls_material'").get();
          if (row) tls = { uploaded: true, ...JSON.parse(row.value) };
        } catch { /* 缺省 */ }
      }
      result = { action, mode: 'dry-run', ok: !!tls.uploaded, tls: { uploaded: tls.uploaded, valid_to: tls.valid_to || null, days_left: tls.days_left || null, match_domain: tls.match_domain } };
    } else if (action === 'config_audit') {
      const inv = require('./config-inventory');
      const { stateOf } = require('./config-model');
      const rows = inv.CONFIG_INVENTORY.map((item) => {
        const visibility = inv.visibilityFor(item);
        return { key: item.key, domain: item.domain, visibility, state: visibility === 'hidden' ? 'unconfigured' : stateOf(db, { key: item.key, store: item.store, sensitivity: item.sensitivity }) };
      });
      result = { action, mode: 'dry-run', ok: true, total: rows.length, items: rows.slice(0, 30) };
    }
  }
  // evidence 落盘（脱敏：结果对象本身不含明文——真实动作只含 info 面）
  if (db) {
    const list = readEvidence(db);
    list.unshift({ action, at: new Date().toISOString(), outcome: result.ok === false ? 'fail' : (result.blocked ? 'blocked' : 'ok'), mode: result.mode });
    db.prepare(`INSERT INTO track_settings (key, value, updated_at) VALUES ('verification_evidence', ?, datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .run(JSON.stringify(list.slice(0, 50)));
    require('../lib/audit').logEvent(db, {
      admin: params.admin || null, action: 'verification_run', resource: 'config_center', resourceId: action,
      details: { action, outcome: result.ok === false ? 'fail' : (result.blocked ? 'blocked' : 'ok'), mode: result.mode },
    });
  }
  return result;
}

module.exports = { ACTIONS, REAL_ACTIONS, runVerification };
