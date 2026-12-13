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

 * [P01 附注·中文原始盘点说明（注释形态，G-61 扫描豁免）]
 *   · enum dlocal|generic|mock，按国路由
 *   · 同上
 *   · MX 国别显式覆盖
 *   · 回调验签密钥（min 32）；调用时读取可热更
 *   · dLocal 凭证四件套之一（标识类）
 *   · dLocal 交易密钥
 *   · dLocal 签名密钥（min 32）
 *   · on|off；生产必须 off（G-93）
 *   · on=沙箱联调
 *   · D0 自有通道地址
 *   · 标识类 key
 *   · generic PSP 签名密钥（min 32）
 *   · 通道显示名
 *   · USDT 折算比价
 *   · real|mock；real 需三件套
 *   · 当前唯一真实实现 generic
 *   · 3PL 回调验签
 *   · OAuth 二件之一（与 API_KEY 或组）
 *   · OAuth 二件之一
 *   · 与 OAuth 二件或组（O14 判据）
 *   · 缺省 https://pro.skydropx.com
 *   · [EST-NOT-VERIFIED] 待沙箱核对
 *   · 寄件人信息（面单 origin_address）
 *   · AC 开头 32 位
 *   · 公钥可展示
 *   · 免 key 汇率源
 *   · meta/tiktok token 已掩码存储（存库即掩码，原文不落库）；track_mock 开关
 *   · 回调地址与分享页的唯一来源（G-92）
 *   · 写请求来源白名单（G-78）
 *   · PEM 上传校验 SAN/有效期；安装属部署层
 *   · 监听端口——改后必须重启进程
 *   · 监听地址
 *   · 服务器环境/KMS 托管，不由后台表单改（README 边界）；重启生效
 *   · vault master key——只来自环境/KMS，缺失拒绝启动 vault
 *   · 数据库路径——只由服务器环境指定
 *   · 备份目录
 *   · 通用回调验签
 *   · 回调来源 IP 白名单
 *   · 内部接口令牌
 *   · 限流窗口启动期读定
 *   · 反代跳数——启动期读定
 *   · 公开上传目录
 *   · 证件影像私有目录（不可公开访问）
 *   · 国别识别 CIDR 文件
 *   · 生产判定根开关——改后必须重启（G-93 自检随启动执行）
 *   · KYC 阈值环境覆盖（缺省取 track_settings cashout.kyc_threshold_cents）
 *   · 上游兼容的库路径别名（MX_DB_PATH 优先）——只由服务器环境指定
 *   · 汇率同步定时任务开关
 *   · 七类合规文档；legal_status approved 由授权人员在后台翻转（不可伪造）
 *   · MX 现金线 UMA 阈值（红线 9）
 *   · CO AML 阈值 + provisional 标志
 *   · 客服 WhatsApp（G-56）
 *   · 运费门槛 / 时效（G-33）
 *   · 出金手续费/最低额/KYC 阈值（红线 8 上限内）
 *   · 横幅宽高比（G-74）
 *   · banner 列表（P19 统一上传）
 *   · 补发单笔/单日上限（G-27）
 *   · 地区开关（巴西隔离红线 11）
 *   · MX 支付提醒窗口
 *   · 回购率（≤9200 bps，G-28）
 *   · 估值面值 + 来源（红线 14）；CSV 导入同步槽位面值
 *   · http(s) 链接或 nominal
 *   · 供应商真实码（vendor != seed_pool）；原始 CSV 不公开
 */
'use strict';

/** @type {Array<{key,domain,store,sensitivity,consumers,restart_required,notes}>} */
const CONFIG_INVENTORY = [
  // ───────── 收款 Provider（dLocal / generic PSP / USDT 通道） ─────────
  { key: 'PSP_MX', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: 'enum dlocal|generic|mock por país' },
  { key: 'PSP_CO', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: 'ídem' },
  { key: 'PSP_CL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: 'ídem' },
  { key: 'PSP_PE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'services/psp-gateway/index.js'], restart_required: false, notes: 'ídem' },
  { key: 'MX_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/index.js'], restart_required: false, notes: 'override explícito para MX' },
  { key: 'MX_PSP_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/mx-psp/index.js'], restart_required: false, notes: 'secreto de verificación de callback (min 32); recarga en caliente' },
  { key: 'DLOCAL_LOGIN', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'parte del set de credenciales dLocal (identificador)' },
  { key: 'DLOCAL_TRANS_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'clave de transacción dLocal' },
  { key: 'DLOCAL_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/dlocal/index.js', 'lib/env-schema.js'], restart_required: false, notes: 'secreto de firma dLocal (min 32)' },
  { key: 'DLOCAL_MOCK', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/dlocal/index.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'on|off; en producción debe ser off (G-93)' },
  { key: 'DLOCAL_SANDBOX', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/dlocal/index.js'], restart_required: false, notes: 'on = sandbox' },
  { key: 'GENERIC_PSP_BASE_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: 'URL del canal propio D0' },
  { key: 'GENERIC_PSP_API_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: 'key de identificación' },
  { key: 'GENERIC_PSP_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/psp-gateway/generic.js', 'lib/env-schema.js'], restart_required: false, notes: 'secreto de firma del PSP genérico (min 32)' },
  { key: 'GENERIC_PSP_LABEL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/psp-gateway/generic.js'], restart_required: false, notes: 'nombre visible del canal' },
  { key: 'MX_USDT_RATE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/mx-psp/usdt.js'], restart_required: false, notes: 'tasa de conversión USDT' },

  // ───────── 出金 payout ─────────
  { key: 'PAYOUT_MODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'scripts/readiness-core.js', 'lib/env-schema.js'], restart_required: false, notes: 'real|mock; real requiere las tres credenciales' },
  { key: 'PAYOUT_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: 'única implementación real actual: generic' },
  { key: 'GENERIC_PAYOUT_BASE_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'GENERIC_PAYOUT_API_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'GENERIC_PAYOUT_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/payout/real.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'PAYOUT_MAX_RETRIES', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/payout/real.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },

  // ───────── 物流 3PL（Skydropx / Estafeta） ─────────
  { key: 'TPL_MODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/index.js', 'lib/env-schema.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'TPL_CARRIER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/index.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'TPL_CALLBACK_SECRET', domain: 'provider', store: 'env', sensitivity: 'sensitive', consumers: ['routes/callback-3pl.js'], restart_required: false, notes: 'verificación de callback 3PL' },
  { key: 'SKYDROPX_CLIENT_ID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'una de dos credenciales OAuth (o grupo con API_KEY)' },
  { key: 'SKYDROPX_CLIENT_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'una de dos credenciales OAuth' },
  { key: 'SKYDROPX_API_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/skydropx.js', 'lib/env-schema.js'], restart_required: false, notes: 'alternativa al par OAuth (criterio O14)' },
  { key: 'SKYDROPX_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'por defecto https://api-pro.skydropx.com/api' },
  { key: 'ESTAFETA_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/3pl/estafeta.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'ESTAFETA_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/3pl/estafeta.js'], restart_required: false, notes: '[EST-NOT-VERIFIED] pendiente de sandbox' },
  ...['SHIP_FROM_DISTRICT', 'SHIP_FROM_COMPANY', 'SHIP_FROM_EMAIL', 'SHIP_FROM_REFERENCE', 'SHIP_PACKAGE_TYPE', 'SHIP_CONSIGNMENT_NOTE'].map(key => ({
    key, domain: 'operations', store: 'env', sensitivity: 'internal', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'Skydropx MX',
  })),
  { key: 'SHIP_FROM_NAME', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'datos del remitente (origin_address de la guía)' },
  { key: 'SHIP_FROM_PHONE', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SHIP_FROM_STREET', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SHIP_FROM_CITY', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SHIP_FROM_STATE', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SHIP_FROM_ZIP', domain: 'operations', store: 'env', sensitivity: 'public', consumers: ['services/3pl/skydropx.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },

  // ───────── SMS ─────────
  { key: 'SMS_PROVIDER', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_TWILIO_ACCOUNT_SID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'formato AC + 32 caracteres' },
  { key: 'SMS_TWILIO_AUTH_TOKEN', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_TWILIO_FROM', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_ID', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_SECRET', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_ALIYUN_SIGN_NAME', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'SMS_ALIYUN_TEMPLATE_CODE', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/sms.js', 'lib/env-schema.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },

  // ───────── 推送 / FX / CAPI ─────────
  { key: 'VAPID_PUBLIC_KEY', domain: 'provider', store: 'env', sensitivity: 'internal', consumers: ['services/push.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'clave pública, mostrable' },
  { key: 'VAPID_PRIVATE_KEY', domain: 'provider', store: 'env', sensitivity: 'secret', consumers: ['services/push.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'VAPID_SUBJECT', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/push.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'FX_URL', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['services/fx-sync.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'fuente de divisas sin API key' },
  { key: 'capi', domain: 'provider', store: 'track_settings', sensitivity: 'sensitive', consumers: ['routes/admin-track.js', 'services/capi/*', 'scripts/readiness-core.js'], restart_required: false, notes: 'tokens meta/tiktok guardados ya enmascarados; interruptor track_mock' },

  // ───────── deployment（域名 / CORS / TLS / 服务器内部参数） ─────────
  { key: 'PUBLIC_BASE_URL', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['lib/env-schema.js', 'services/psp-gateway/*', 'services/payout/real.js'], restart_required: false, notes: 'única fuente de callback y share URLs (G-92)' },
  { key: 'CORS_ORIGIN', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['index.js', 'lib/env-schema.js'], restart_required: false, notes: 'lista blanca de origen para escrituras (G-78)' },
  { key: 'TLS_CERT', domain: 'deployment', store: 'upload', sensitivity: 'public', consumers: ['(P13: carga de materiales de certificado)'], restart_required: false, notes: 'PEM: validar SAN/vigencia; la instalación es capa de despliegue' },
  { key: 'PORT', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: 'puerto de escucha; requiere reinicio' },
  { key: 'HOST', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: 'dirección de escucha' },
  { key: 'JWT_SECRET', domain: 'deployment', store: 'env', sensitivity: 'secret', consumers: ['middleware/auth.js', 'middleware/admin-auth.js', 'lib/secret.js'], restart_required: true, notes: 'gestionada por entorno/KMS del servidor; fuera del formulario; requiere reinicio' },
  { key: 'CONFIG_ENCRYPTION_KEY', domain: 'deployment', store: 'env', sensitivity: 'secret', consumers: ['(P05: master key del vault en lib/config-vault)'], restart_required: true, notes: 'master key del vault: solo entorno/KMS; sin ella el vault no arranca' },
  { key: 'MX_DB_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/db.js', 'scripts/*'], restart_required: true, notes: 'ruta de la base de datos; solo entorno del servidor' },
  { key: 'BACKUP_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: 'directorio de respaldo' },
  { key: 'BACKUP_INTERVAL', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'BACKUP_RETENTION', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'BACKUP_ENABLED', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: 'ver cabecera de config-inventory' },
  { key: 'CALLBACK_SECRET', domain: 'deployment', store: 'env', sensitivity: 'sensitive', consumers: ['lib/callback-handler.js'], restart_required: false, notes: 'verificación general de callbacks' },
  { key: 'CALLBACK_ALLOWED_IPS', domain: 'deployment', store: 'env', sensitivity: 'public', consumers: ['lib/callback-handler.js'], restart_required: false, notes: 'lista blanca de IPs de callback' },
  { key: 'INTERNAL_API_KEY', domain: 'deployment', store: 'vault', sensitivity: 'sensitive', consumers: ['routes/order-ext.js'], restart_required: false, notes: 'token de API interna' },
  { key: 'RATE_LIMIT_WINDOW_MS', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: 'ventana de rate limit, leída al arrancar' },
  { key: 'RATE_LIMIT_MAX', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: 'ver cabecera de config-inventory' },
  { key: 'TRUST_PROXY_HOPS', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: true, notes: 'saltos de proxy inverso, leído al arrancar' },
  { key: 'UPLOAD_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/upload.js'], restart_required: true, notes: 'directorio público de subidas' },
  { key: 'KYC_PRIVATE_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/admin-mx.js:1100'], restart_required: false, notes: 'directorio privado de imágenes KYC (no público)' },
  { key: 'DEPLOY_PRIVATE_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/admin-config-center.js'], restart_required: false, notes: 'directorio privado de materiales TLS (no público)' },
  { key: 'MATERIAL_PRIVATE_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/material-upload.js'], restart_required: false, notes: 'directorio privado de materiales operativos (no público)' },
  { key: 'EVIDENCE_DIR', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/q-evidence-center.js'], restart_required: false, notes: 'directorio privado de evidencia (no público)' },
  { key: 'DEPLOY_AGENT_URL', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['routes/admin-infra.js'], restart_required: true, notes: 'endpoint del agente de despliegue (server-only)' },
  { key: 'DEPLOY_AGENT_TOKEN', domain: 'deployment', store: 'env', sensitivity: 'secret', consumers: ['routes/admin-infra.js'], restart_required: true, notes: 'token del agente de despliegue (server-only)' },
  { key: 'GEOIP_CIDR_FILE', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['services/fx-sync.js'], restart_required: false, notes: 'archivo CIDR de geolocalización' },
  { key: 'NODE_ENV', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/env-schema.js', 'scripts/readiness-core.js', 'lib/prod-startup-check.js'], restart_required: true, notes: 'interruptor raíz de producción; requiere reinicio (G-93)' },
  { key: 'MX_KYC_THRESHOLD_MX', domain: 'compliance', store: 'env', sensitivity: 'public', consumers: ['routes/member-ext.js'], restart_required: false, notes: 'override de umbral KYC por entorno' },
  { key: 'DB_PATH', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['lib/db.js'], restart_required: true, notes: 'alias de ruta de BD (MX_DB_PATH tiene prioridad)' },
  { key: 'MX_FX_SYNC', domain: 'deployment', store: 'env', sensitivity: 'internal', consumers: ['index.js'], restart_required: false, notes: 'interruptor del job de sincronización de divisas' },

  // ───────── compliance（法务 / AML / 合规文档） ─────────
  { key: 'agreement', domain: 'compliance', store: 'agreement', sensitivity: 'public', consumers: ['lib/legal-docs.js', 'routes/config.js', 'scripts/readiness-core.js'], restart_required: false, notes: 'siete tipos de documentos legales; approved solo por personal autorizado' },
  { key: 'lfpiorpi', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js', 'lib/risk-rules.js'], restart_required: false, notes: 'umbral UMA de efectivo MX (línea roja 9)' },
  { key: 'aml_co', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: 'umbral AML CO + bandera provisional' },
  { key: 'aml_cl', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: 'ídem' },
  { key: 'aml_pe', domain: 'compliance', store: 'track_settings', sensitivity: 'public', consumers: ['scripts/readiness-core.js', 'lib/cashout-country.js'], restart_required: false, notes: 'ídem' },

  // ───────── operations（客服 / 运营参数） ─────────
  { key: 'service_config', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:286', 'routes/config.js'], restart_required: false, notes: 'WhatsApp de soporte (G-56)' },
  { key: 'shipping_mx', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/shipping-mx.js', 'routes/admin-mx.js:481'], restart_required: false, notes: 'umbral de envío / plazos (G-33)' },
  { key: 'cashout', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['lib/cashout.js', 'routes/admin-mx.js:509'], restart_required: false, notes: 'comisión/mínimo/umbral KYC de retiros (línea roja 8)' },
  { key: 'banner_ratio', domain: 'operations', store: 'sys_config', sensitivity: 'public', consumers: ['routes/admin-mx.js:535', 'routes/fair.js'], restart_required: false, notes: 'relación de aspecto de banners (G-74)' },
  { key: 'banner_config', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:671', 'routes/config.js', 'scripts/commercial-readiness.js'], restart_required: false, notes: 'lista de banners (carga unificada P19)' },
  { key: 'wallet_grant', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:863'], restart_required: false, notes: 'límites de abono único/diario (G-27)' },
  { key: 'region_policy', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/admin-mx.js:423', 'services/fx-sync.js'], restart_required: false, notes: 'interruptores regionales (aislamiento BR, línea roja 11)' },
  { key: 'mxpay', domain: 'operations', store: 'track_settings', sensitivity: 'public', consumers: ['routes/callback-mx.js:129'], restart_required: false, notes: 'ventana de recordatorio de pago MX' },
  { key: 'recycle_rate', domain: 'operations', store: 'blind_box_rate', sensitivity: 'public', consumers: ['routes/admin-mx.js:358', 'lib/recycle.js'], restart_required: false, notes: 'tasa de reciclaje (≤9200 bps, G-28)' },

  // ───────── inventory（估值来源 / 数字码库存） ─────────
  { key: 'goods.msrp_mx', domain: 'inventory', store: 'goods', sensitivity: 'public', consumers: ['lib/msrp-source.js', 'scripts/import-msrp-sources.js', 'routes/fair.js'], restart_required: false, notes: 'valor nominal + fuente (línea roja 14); la importación CSV sincroniza slots' },
  { key: 'goods.msrp_source', domain: 'inventory', store: 'goods', sensitivity: 'public', consumers: ['lib/msrp-source.js', 'scripts/import-msrp-sources.js'], restart_required: false, notes: 'enlace http(s) o nominal' },
  { key: 'digital_code', domain: 'inventory', store: 'digital_code', sensitivity: 'public', consumers: ['lib/digital-code.js', 'scripts/import-digital-codes.js', 'routes/admin-mx.js:831'], restart_required: false, notes: 'códigos reales del proveedor (vendor != seed_pool); CSV no público' },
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
