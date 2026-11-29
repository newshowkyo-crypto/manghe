/**
 * LOOP-Q Q01：Q 契约——配置面矩阵、九态状态机枚举、证据约束（LOOP-Q 全程单一事实源）。
 *
 * Q_CONFIG_CONTRACT：每个上线相关键的 storage（vault=凭证入 AEAD / env=部署面 /
 * server-only=永不经后台）与 ui_visibility。Q02 覆盖矩阵、Q06-Q12 resolver 接线、
 * Q13 UI、Q35 开流量硬闸全部引用本契约，不另起清单。
 *
 * Q_STATES：在 P02 七态基础上补 workflow 态 blocked（外部动作待授权/待执行）与
 * authorized（有效审批产生）——G1–G9 状态机（Q22）与部署工作流（Q14/Q16/Q17）共用。
 *
 * Q_EVIDENCE_CONTRACT：所有真实动作的证据条目形状（kind/ref/sha256/at/actor/gate_ref），
 * 入库即脱敏（redact_on_store），禁止 value 通道（凭证明文永不经证据面）。
 */
'use strict';

const Q_CONFIG_CONTRACT = [
  // vault（凭证面——resolver 唯一读取口径）
  ...['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'GENERIC_PSP_BASE_URL', 'GENERIC_PSP_API_KEY', 'GENERIC_PSP_SECRET',
    'GENERIC_PAYOUT_BASE_URL', 'GENERIC_PAYOUT_API_KEY', 'GENERIC_PAYOUT_SECRET', 'SMS_TWILIO_ACCOUNT_SID', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_TWILIO_FROM',
    'SMS_ALIYUN_ACCESS_KEY_ID', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'SMS_ALIYUN_SIGN_NAME', 'SMS_ALIYUN_TEMPLATE_CODE',
    'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY',
    'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'FX_URL',
    'CALLBACK_SECRET', 'TPL_CALLBACK_SECRET', 'MX_PSP_SECRET', 'INTERNAL_API_KEY',
  ].map((key) => ({ key, storage: 'vault', ui_visibility: 'masked' })),
  // env（部署面——安装包/代理，不可后台活改）
  ...['PUBLIC_BASE_URL', 'CORS_ORIGIN', 'CALLBACK_ALLOWED_IPS', 'SHIP_FROM_NAME', 'SHIP_FROM_PHONE', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_STATE', 'SHIP_FROM_ZIP',
    'BACKUP_PATH', 'BACKUP_INTERVAL', 'BACKUP_RETENTION', 'BACKUP_ENABLED', 'GEOIP_CIDR_FILE',
  ].map((key) => ({ key, storage: 'env', ui_visibility: 'editable' })),
  // server-only（永不经后台表单）
  ...['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'MX_DB_PATH', 'DB_PATH', 'NODE_ENV', 'PORT', 'HOST',
    'TRUST_PROXY_HOPS', 'RATE_LIMIT_WINDOW_MS', 'RATE_LIMIT_MAX', 'UPLOAD_DIR', 'KYC_PRIVATE_DIR', 'DEPLOY_PRIVATE_DIR', 'MATERIAL_PRIVATE_DIR', 'EVIDENCE_DIR',
  ].map((key) => ({ key, storage: 'server-only', ui_visibility: 'hidden' })),
  // 部署代理面（agent 协议键——Q14）
  ...['DEPLOY_AGENT_URL', 'DEPLOY_AGENT_TOKEN'].map((key) => ({ key, storage: 'server-only', ui_visibility: 'hidden' })),
];

const Q_STATES = new Set([
  'unconfigured', 'configured', 'invalid_format', 'pending_verification', 'verified',
  'revoked', 'restart_required', 'blocked', 'authorized',
]);

const Q_EVIDENCE_CONTRACT = {
  required_fields: ['kind', 'ref', 'sha256', 'at', 'actor', 'gate_ref'],
  optional_fields: ['rollback_ref', 'amount_limit_mxn', 'expires_at'],
  forbidden_fields: ['value', 'plaintext', 'secret'],
  redact_on_store: true,
  // 证据种类白名单（Q23 落库形态）
  kinds: ['order_id', 'provider_txn_id', 'callback_digest', 'screenshot', 'certificate', 'contract', 'legal_review', 'rollback_ref', 'sandbox_log', 'reconciliation'],
};

module.exports = { Q_CONFIG_CONTRACT, Q_STATES, Q_EVIDENCE_CONTRACT };
