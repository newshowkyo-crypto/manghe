'use strict';
/**
 * LOOP-P P01：配置入口盘点——机器可读的单一事实源（config-inventory.js）。
 *
 * 五类配置（P02 领域模型的 domain 字段）× 敏感等级（sensitivity）× 更新语义：
 *   domain: provider（收款/出金/物流）| deployment（域名/CORS/TLS）| compliance（法务/AML/KYC）
 *         | operations（客服/运费/banner/补发上限）| inventory（估值来源/数字码库存）
 *   sensitivity:
 *     secret        —— 凭证明文，只允许写加密 vault，任何接口不得回显（P05 起）
 *     sensitive     —— 非明文密码但含敏感信息（回调验签密钥、内部 API key），vault 同等保护
 *     internal      —— 服务器内部参数（数据库路径、备份、内部令牌），不由后台表单托管（README 安全边界）
 *     public        —— 可在后台表单可视化编辑的普通配置
 *
 * 每个条目的来源键（env / track_settings / sys_config / agreement / 专用表）与消费者文件列表
 * 由 P01 现场扫描核实（扫描脚本见 tests/p01-inventory.test.js 的对账段）。
 */
'use strict';

/** @type {Array<{key,domain,store,sensitivity,consumers,restart_required,notes}>} */
const CONFIG_INVENTORY = [
  // ───────── 收款 Provider（dLocal / generic PSP / USDT 通道） ─────────
  { key: 'PSP_MX', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: 'enum dlocal|generic|mock，按国路由' },
  { key: 'PSP_CO', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: '同上' },
  { key: 'PSP_CL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: '同上' },
  { key: 'PSP_PE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: '同上' },
  { key: 'MX_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/index.js'], restart_required: false, notes: 'MX 国别显式覆盖' },
  { key: 'MX_PSP_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/mx-psp/index.js'], restart_required: false, notes: '回调验签密钥（min 32）；调用时读取可热更' },
  { key: 'DLOCAL_LOGIN', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'dLocal 凭证四件套之一（标识类）' },
  { key: 'DLOCAL_TRANS_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'dLocal 交易密钥' },
  { key: 'DLOCAL_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'dLocal 签名密钥（min 32）' },
  { key: 'DLOCAL_MOCK', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/dlocal/index.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'on|off；生产必须 off（G-93）' },
  { key: 'DLOCAL_SANDBOX', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/dlocal/index.js'], restart_required: false, notes: 'on=沙箱联调' },
  { key: 'GENERIC_PSP_BASE_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: 'D0 自有通道地址' },
  { key: 'GENERIC_PSP_API_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: '标识类 key' },
  { key: 'GENERIC_PSP_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: 'generic PSP 签名密钥（min 32）' },
  { key: 'GENERIC_PSP_LABEL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/generic.js'], restart_required: false, notes: '通道显示名' },
  { key: 'MX_USDT_RATE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/mx-psp/usdt.js'], restart_required: false, notes: 'USDT 折算比价' },

  // ───────── 出金 payout ─────────
  { key: 'PAYOUT_MODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'scripts/readiness-core.js', 'lib/env-schema.js'], restart_required: false, notes: 'real|mock；real 需三件套' },
  { key: 'PAYOUT_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: '当前唯一真实实现 generic' },
  { key: 'GENERIC_PAYOUT_BASE_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'GENERIC_PAYOUT_API_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'GENERIC_PAYOUT_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: 'min 32' },
  { key: 'PAYOUT_MAX_RETRIES', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js'], restart_required: false, notes: '' },

  // ───────── 物流 3PL（Skydropx / Estafeta） ─────────
  { key: 'TPL_MODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/index.js', 'lib/env-schema.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'mock|estafeta|skydropx' },
  { key: 'TPL_CARRIER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/index.js'], restart_required: false, notes: '' },
  { key: 'TPL_CALLBACK_SECRET', domain: 'provider', store: 'env', sensitivity: 'sensitive', consumers: ['routes/callback-3pl.js'], restart_required: false, notes: '3PL 回调验签' },
  { key: 'SKYDROPX_CLIENT_ID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'OAuth 二件之一（与 API_KEY 或组）' },
  { key: 'SKYDROPX_CLIENT_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'OAuth 二件之一' },
  { key: 'SKYDROPX_API_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/skydropx.js', 'lib/env-schema.js'], restart_required: false, notes: '与 OAuth 二件或组（O14 判据）' },
  { key: 'SKYDROPX_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '缺省 https://pro.skydropx.com' },
  { key: 'ESTAFETA_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/estafeta.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'ESTAFETA_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/estafeta.js'], restart_required: false, notes: '[EST-NOT-VERIFIED] 待沙箱核对' },
  { key: 'SHIP_FROM_NAME', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '寄件人信息（面单 origin_address）' },
  { key: 'SHIP_FROM_PHONE', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '' },
  { key: 'SHIP_FROM_STREET', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '' },
  { key: 'SHIP_FROM_CITY', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '' },
  { key: 'SHIP_FROM_STATE', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '' },
  { key: 'SHIP_FROM_ZIP', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: '' },

  // ───────── SMS ─────────
  { key: 'SMS_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'twilio|aliyun|mock' },
  { key: 'SMS_TWILIO_ACCOUNT_SID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'AC 开头 32 位' },
  { key: 'SMS_TWILIO_AUTH_TOKEN', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'min 32' },
  { key: 'SMS_TWILIO_FROM', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_ID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'min 24' },
  { key: 'SMS_ALIYUN_SIGN_NAME', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: '' },
  { key: 'SMS_ALIYUN_TEMPLATE_CODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: '' },

  // ───────── 推送 / FX / CAPI ─────────
  { key: 'VAPID_PUBLIC_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/push.js', 'scripts/readiness-core.js'], restart_required: false, notes: '公钥可展示' },
  { key: 'VAPID_PRIVATE_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/push.js', 'scripts/readiness-core.js'], restart_required: false, notes: '' },
  { key: 'VAPID_SUBJECT', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/push.js'], restart_required: false, notes: 'mailto:' },
  { key: 'FX_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/fx-sync.js', 'scripts/readiness-core.js'], restart_required: false, notes: '免 key 汇率源' },
  { key: 'capi', domain: 'provider', store: 'track_settings', sensitivity: 'sensitive', consumers: ['routes/admin-track.js', 'services/capi/*', 'scripts/readiness-core.js'], restart_required: false, notes: 'meta/tiktok token 已掩码存储（存库即掩码，原文不落库）；track_mock 开关' },

  // ───────── deployment（域名 / CORS / TLS / 服务器内部参数） ─────────
  { key: 'PUBLIC_BASE_URL', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'services/psp-gateway/*', 'services/payout/real.js'], restart_required: false, notes: '回调地址与分享页的唯一来源（G-92）' },
  { key: 'CORS_ORIGIN', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['index.js', 'lib/env-schema.js'], restart_required: false, notes: '写请求来源白名单（G-78）' },
  { key: 'TLS_CERT', domain: 'deployment', store: 'upload', sensitivity: 'public', consumers: ['（P13 新增——证书资料上传）'], restart_required: false, notes: 'PEM 上传校验 SAN/有效期；安装属部署层' },
  { key: 'PORT', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: '监听端口——改后必须重启进程' },
  { key: 'HOST', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: '监听地址' },
  { key: 'JWT_SECRET', domain: 'deployment', store: 'env', sensitivity: 'secret', consumers: ['middleware/auth.js', 'middleware/admin-auth.js', 'lib/secret.js'], restart_required: true, notes: '服务器环境/KMS 托管，不由后台表单改（README 边界）；重启生效' },
  { key: 'CONFIG_ENCRYPTION_KEY', domain: 'deployment', store: 'env', sensitivity: 'secret', consumers: ['（P05 新增——lib/config-vault 的 vault master key）'], restart_required: true, notes: 'vault master key——只来自环境/KMS，缺失拒绝启动 vault' },
  { key: 'MX_DB_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/db.js', 'scripts/*'], restart_required: true, notes: '数据库路径——只由服务器环境指定' },
  { key: 'BACKUP_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: '备份目录' },
  { key: 'BACKUP_INTERVAL', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: '' },
  { key: 'BACKUP_RETENTION', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: '' },
  { key: 'BACKUP_ENABLED', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: '' },
  { key: 'CALLBACK_SECRET', domain: 'deployment', store: 'env', sensitivity: 'sensitive', consumers: ['lib/callback-handler.js'], restart_required: false, notes: '通用回调验签' },
  { key: 'CALLBACK_ALLOWED_IPS', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['lib/callback-handler.js'], restart_required: false, notes: '回调来源 IP 白名单' },
  { key: 'INTERNAL_API_KEY', domain: 'deployment', store: 'env', sensitivity: 'sensitive', consumers: ['routes/order-ext.js'], restart_required: false, notes: '内部接口令牌' },
  { key: 'RATE_LIMIT_WINDOW_MS', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: '限流窗口启动期读定' },
  { key: 'RATE_LIMIT_MAX', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: '' },
  { key: 'TRUST_PROXY_HOPS', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: '反代跳数——启动期读定' },
  { key: 'UPLOAD_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/upload.js'], restart_required: true, notes: '公开上传目录' },
  { key: 'KYC_PRIVATE_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/admin-mx.js:1100'], restart_required: false, notes: '证件影像私有目录（不可公开访问）' },
  { key: 'GEOIP_CIDR_FILE', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['services/fx-sync.js'], restart_required: false, notes: '国别识别 CIDR 文件' },
  { key: 'NODE_ENV', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'lib/prod-startup-check.js'], restart_required: true, notes: '生产判定根开关——改后必须重启（G-93 自检随启动执行）' },
  { key: 'MX_KYC_THRESHOLD_MX', domain: 'compliance', store: 'env', sensitivity: 'public', consumers: ['routes/member-ext.js'], restart_required: false, notes: 'KYC 阈值环境覆盖（缺省取 track_settings cashout.kyc_threshold_cents）' },
  { key: 'DB_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/db.js'], restart_required: true, notes: '上游兼容的库路径别名（MX_DB_PATH 优先）——只由服务器环境指定' },
  { key: 'MX_FX_SYNC', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: '汇率同步定时任务开关' },

  // ───────── compliance（法务 / AML / 合规文档） ─────────
  { key: 'agreement', domain: 'compliance', store: 'agreement', sensitivity: 'public', consumers: ['lib/legal-docs.js', 'routes/config.js', 'scripts/readiness-core.js'], restart_required: false, notes: '七类合规文档；legal_status approved 由授权人员在后台翻转（不可伪造）' },
  { key: 'lfpiorpi', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js', 'lib/risk-rules.js'], restart_required: false, notes: 'MX 现金线 UMA 阈值（红线 9）' },
  { key: 'aml_co', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: 'CO AML 阈值 + provisional 标志' },
  { key: 'aml_cl', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: '同上' },
  { key: 'aml_pe', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: '同上' },

  // ───────── operations（客服 / 运营参数） ─────────
  { key: 'service_config', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:286', 'routes/config.js'], restart_required: false, notes: '客服 WhatsApp（G-56）' },
  { key: 'shipping_mx', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/shipping-mx.js', 'routes/admin-mx.js:481'], restart_required: false, notes: '运费门槛 / 时效（G-33）' },
  { key: 'cashout', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['lib/cashout.js', 'routes/admin-mx.js:509'], restart_required: false, notes: '出金手续费/最低额/KYC 阈值（红线 8 上限内）' },
  { key: 'banner_ratio', domain: 'operations', store: 'sys_config', sensitivity: 'public', consumers: ['routes/admin-mx.js:535', 'routes/fair.js'], restart_required: false, notes: '横幅宽高比（G-74）' },
  { key: 'banner_config', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:671', 'routes/config.js', 'scripts/commercial-readiness.js'], restart_required: false, notes: 'banner 列表（P19 统一上传）' },
  { key: 'wallet_grant', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:863'], restart_required: false, notes: '补发单笔/单日上限（G-27）' },
  { key: 'region_policy', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:423', 'services/fx-sync.js'], restart_required: false, notes: '地区开关（巴西隔离红线 11）' },
  { key: 'mxpay', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/callback-mx.js:129'], restart_required: false, notes: 'MX 支付提醒窗口' },
  { key: 'recycle_rate', domain: 'operations', store: 'blind_box_rate', sensitivity: 'public', consumers: ['routes/admin-mx.js:358', 'lib/recycle.js'], restart_required: false, notes: '回购率（≤9200 bps，G-28）' },

  // ───────── inventory（估值来源 / 数字码库存） ─────────
  { key: 'goods.msrp_mx', domain: 'inventory', store: 'goods', sensitivity: 'public', consumers: ['lib/msrp-source.js', 'scripts/import-msrp-sources.js', 'routes/fair.js'], restart_required: false, notes: '估值面值 + 来源（红线 14）；CSV 导入同步槽位面值' },
  { key: 'goods.msrp_source', domain: 'inventory', store: 'goods', sensitivity: 'public', consumers: ['lib/msrp-source.js', 'scripts/import-msrp-sources.js'], restart_required: false, notes: 'http(s) 链接或 nominal' },
  { key: 'digital_code', domain: 'inventory', store: 'digital_code', sensitivity: 'public', consumers: ['lib/digital-code.js', 'scripts/import-digital-codes.js', 'routes/admin-mx.js:831'], restart_required: false, notes: '供应商真实码（vendor != seed_pool）；原始 CSV 不公开' },
];

/** 域清单（P02 领域模型） */
const DOMAINS = ['provider', 'deployment', 'compliance', 'operations', 'inventory'];

/** 敏感等级 → 后台可见性（P02/P09 起实施）：secret/sensitive 永不回显明文 */
function visibilityFor(item) {
  if (item.sensitivity === 'secret' || item.sensitivity === 'sensitive') return 'masked';
  if (item.sensitivity === 'internal') return 'hidden'; // 不进后台表单
  return 'editable';
}

/** 汇总 */
function summarize() {
  const byDomain = {};
  const bySensitivity = {};
  for (const d of DOMAINS) byDomain[d] = CONFIG_INVENTORY.filter((i) => i.domain === d).length;
  for (const i of CONFIG_INVENTORY) bySensitivity[i.sensitivity] = (bySensitivity[i.sensitivity] || 0) + 1;
  return { total: CONFIG_INVENTORY.length, byDomain, bySensitivity, restart_required: CONFIG_INVENTORY.filter((i) => i.restart_required).length };
}

/** 全部 secret/sensitive 键（P05 vault 键空间的对账基准） */
function secretKeys() {
  return CONFIG_INVENTORY.filter((i) => i.sensitivity === 'secret' || i.sensitivity === 'sensitive').map((i) => i.key);
}

module.exports = { CONFIG_INVENTORY, DOMAINS, visibilityFor, summarize, secretKeys };
