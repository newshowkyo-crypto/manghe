/**
 * admin-msg-zh.js — V07（LOOP-V）：后台 API 西语消息 → 中文映射。
 *
 * 规则（约束执行要求 2）：后台管理页看到的 API 错误、权限拒绝、上架阻断原因必须中文，
 * 不得把西语 msg 直接透传到管理界面。前台用户的西语文案不经此映射（走前台本地化链路）。
 *
 * 消费方式：admin/src/utils/api.js 响应拦截器在 toast/confirm 前调 adminMsgZh(msg)。
 * 顺序：整句（EXACT）→ ERR_XXX 错误码（ERR_MAP + 冒号后说明）→ 句式（PATTERNS）。
 * ERR_XXX 冒号后的说明里，已知的西语片段按 FRAGMENTS 译出并保留其中的字段名 / 数值；
 * 仍含西语的片段不展示（错误码的中文释义已说明问题）。整条都没命中的消息原样返回。
 *
 * 覆盖面由 tests/admin-msg-coverage.test.js 钉住：后台专用接口文件里的 msg 字面量逐条过
 * adminMsgZh()，译后不得残留西语 / 英文单词——新增提示必须同时补这里的映射。
 */
'use strict';

// 本文件为 API lib/admin-msg-zh.js 的 ESM 副本（由 V07 手工同步；语义须与 API 侧一致）
// 漂移由 tests/admin-msg-zh-parity.test.js 断言


/** 精确映射表（整句） */
const EXACT = {
  // 上传（upload.js）
  'No se subió ningún archivo.': '未收到任何文件。',
  'Tipo de archivo no válido.': '文件类型无效。',
  'Tipo de archivo no admitido.': '不支持的文件类型。',
  'Subida exitosa.': '上传成功。',
  'Error al subir.': '上传失败。',
  // admin-crud / admin-auth
  'Nombre de tabla no válido.': '表名无效。',
  'Falta la lista de IDs.': '缺少 ID 列表。',
  'Valor de estado no válido.': '状态值无效。',
  'La tabla no tiene el campo status.': '该表没有 status 字段。',
  'Falta el ID.': '缺少 ID。',
  'El registro no existe.': '记录不存在。',
  'Consulta exitosa.': '查询成功。',
  'Estado actualizado: 1 registros': '已更新 1 条记录的状态',
  'Usuario y contraseña son obligatorios.': '请输入用户名和密码。',
  'Contraseña incorrecta.': '密码错误。',
  'Actualizado correctamente.': '更新成功。',
  'Guardado correctamente.': '保存成功。',
  'Caja no encontrada': '盒子不存在',
  'Caja no encontrada o desactivada': '盒子不存在或未上架',
  'Producto no encontrado': '奖品不存在',
  'Miembro no encontrado': '会员不存在',
  'cashout no encontrada': '出金单不存在',
  'Sin permiso para config_center.update': '没有配置中心的更新权限',
  // admin-crud 通用增删改的其余提示
  'Datos vacíos o campo no permitido.': '没有可保存的字段，请检查表单内容。',
  'Campo u orden de clasificación no válido.': '排序字段或方向无效。',
  'Paginación no válida.': '页码或每页条数无效。',
  'Creado correctamente.': '创建成功。',
  'Eliminado correctamente.': '删除成功。',
  'No hay campos para actualizar.': '没有可更新的字段。',
  'Faltan los datos a actualizar.': '缺少要更新的数据。',
  'Faltan los datos de importación.': '缺少要导入的数据。',
  'Cambiar el tipo de cambio requiere superadministrador.': '修改汇率需要超级管理员。',
  // 登录与鉴权（admin.js / middleware/admin-auth.js）
  'Inicio de sesión exitoso.': '登录成功。',
  'El administrador no existe o está desactivado.': '管理员不存在或已停用。',
  'El administrador no existe.': '管理员不存在。',
  'La cuenta de administrador está desactivada.': '该管理员账号已停用。',
  'Se requieren permisos de administrador.': '需要管理员权限。',
  'Token no válido o expirado.': '登录凭证无效或已过期，请重新登录。',
  'Tu sesión ha expirado. Inicia sesión de nuevo.': '登录已过期，请重新登录。',
  'Los permisos cambiaron. Inicia sesión de nuevo.': '权限已变更，请重新登录。',
  'El grupo de permisos está desactivado.': '该权限组已停用。',
  'No tienes permisos para esta acción.': '没有执行该操作的权限。',
  // 修改密码（admin.js）
  'La contraseña actual y la nueva son obligatorias.': '请输入当前密码和新密码。',
  'Contraseña actualizada. Inicia sesión de nuevo con la nueva contraseña.': '密码已更新，请用新密码重新登录。',
  // 角色 / 权限（admin.js）
  'El rol no existe.': '角色不存在。',
  'Falta el ID del rol.': '缺少角色 ID。',
  'Formato de permisos no válido.': '权限数据格式无效。',
  'Permisos guardados.': '权限已保存。',
  // 投诉与数据清理（admin.js）
  'Falta el ID de la queja.': '缺少投诉 ID。',
  'La queja no existe.': '投诉不存在。',
  'Estado de procesamiento no válido.': '处理状态无效。',
  'Procesado correctamente.': '处理成功。',
  'Datos de configuración no válidos.': '配置数据无效。',
  'Configuración guardada.': '配置已保存。',
  'Falta el tipo de limpieza.': '缺少清理类型。',
  'Tipo de limpieza no válido.': '清理类型无效。',
  // 各路由 catch 分支的统一兜底错误
  'Error interno del servidor': '服务器内部错误，请稍后重试',
  // MX 后台（admin-mx.js / admin-mx 的活动 / 裂变 / track 页面）
  'El arreglo channels es obligatorio.': '缺少渠道列表。',
  'El arreglo banners es obligatorio.': '缺少 banner 列表。',
  'Nada que guardar: whatsapp / support_url / work_time / message.': '没有可保存的内容（WhatsApp、客服链接、工作时间、留言都为空）。',
  'rates es obligatorio.': '缺少回购率表。',
  'Guarda rates primero.': '请先保存回购率。',
  'Incidencia marcada': '已标记异常',
  'Riesgo resuelto': '风险已标记为已处理',
  'Envío cancelado': '发货已取消',
  'action debe ser approved|paid|rejected.': '操作类型无效。',
  'action debe ser freeze|unfreeze|cancel.': '操作类型无效。',
  'action debe ser pause|resume.': '操作类型无效。',
  'action debe ser suspend|activate|rate.': '操作类型无效。',
  'El registro de comisión no existe.': '佣金记录不存在。',
  'Liquidado; no se puede cancelar.': '该记录已结算，不能取消。',
  'ref_code es obligatorio.': '缺少邀请码。',
  'La promoción no existe.': '活动不存在。',
  'target_url es obligatorio.': '缺少目标链接。',
  'base_url es obligatorio.': '缺少基础链接。',
  'El código KOL ya existe.': 'KOL 代码已存在。',
  // 上架阻断面板（admin-assets V21/V23：码位形态，文案由前端拼）
  DEMO_MSRP_SOURCE: '存在使用演示估值来源的奖品（占位 URL）——生产前须替换真实溯源。',
  'mx.price_cents no configurado': '未配置 MX 售价',
    // 上架守卫（admin-mx / goods-msrp / admin-assets）
  'Suma de probabilidades ≠ 10000': '概率总和 ≠ 10000',
  'Sin slots en venta': '没有在售槽位',
  'Falta la portada de la caja': '盒子缺少封面图',
  'Sin precios por país CO/CL/PE (MX normal)': '未配置 CO/CL/PE 国别价（MX 价照常）',
};

/** ERR_XXX 前缀映射（取冒号前码，中文释义；冒号后说明见文件头的处理顺序） */
const ERR_MAP = {
  ERR_RATE_OUT_OF_RANGE: '回购率超出区间（须 8000–9200 bps，G-28）',
  ERR_MSRP_SOURCE_REQUIRED: '奖品缺少估值来源（红线 14/G-14）',
  ERR_MSRP_SOURCE_INVALID: '估值来源形式不合法（须绝对 http(s) 链接或 nominal）',
  ERR_MSRP_MISMATCH: '槽位面值与奖品参考估值不一致',
  ERR_EV_BELOW_PRICE: '期望价值低于售价（红线 A2）',
  ERR_EV_INVALID: '期望价值校验未通过',
  ERR_RECYCLE_EV_OVER_CAP: '回购后期望超过售价 95% 上限（G-28）',
  ERR_BAD_PRICE: '售价无效（须为正整数分）',
  ERR_BAD_ITEMS: '槽位数据无效',
  ERR_BAD_ITEM: '槽位条目无效',
  ERR_BAD_ID: 'ID 无效',
  ERR_BAD_MSRP: '估值无效（须非负整数分）',
  ERR_BAD_PARCEL: '包裹尺寸 / 重量无效（须为正数）',
  ERR_BAD_FULFILL: '履约类型无效（须为 digital / stock / dropship）',
  ERR_BAD_MEMBER: '会员编号无效',
  ERR_BAD_AMOUNT: '金额无效（须为正整数分）',
  ERR_BAD_REASON: '原因须为 5–200 个字符',
  ERR_BAD_REQUEST_ID: '缺少 request_id（最多 100 个字符）',
  ERR_REQUEST_ID_CONFLICT: '同一 request_id 不能带不同参数重复使用',
  ERR_GRANT_LIMIT_EXCEEDED: '超过发放限额',
  ERR_BAD_LIMITS: '两个限额都须为正整数',
  ERR_BAD_NOTE: '原因 / 备注必填',
  ERR_BAD_THRESHOLD: '阈值须为正数',
  ERR_BAD_TRANSITION: '状态流转不允许',
  ERR_RETRY_NEEDS_APPROVED: '只有已批准的订单可以重试',
  ERR_RETRY_NOT_FAILED: '只有失败或可重试的订单可以重试',
  ERR_RISK_NOT_FOUND: '该订单没有待处理的风险',
  ERR_SHIPPING_CANNOT_CANCEL: '该发货单不能取消（已生成运单或已结束）',
  ERR_NOT_FOUND: '记录不存在',
  ERR_BAD_SHIPPING: '运费 / 时效无效',
  ERR_BAD_CASHOUT: '出金限额无效（单位：分）',
  ERR_BAD_COUNTRY_POLICY: '国别运费 / 最低金额无效',
  ERR_BAD_KYC_THRESHOLD: 'KYC 阈值须在 0–200000 分之间（MX$2,000，红线 8）',
  ERR_BAD_RATIO: '宽高比格式须为「宽 / 高」（如 16 / 9）',
  ERR_BAD_SUPPORT_URL: '只支持 http(s) 链接',
  ERR_BAD_WHATSAPP: 'WhatsApp 号码须为 10 位数字（可带 +52）',
  ERR_BAD_PHONE: '电话须为 10 位数字',
  ERR_BAD_ZIP: '邮编须为 5 位数字（G-30）',
  ERR_BAD_DOC_TYPE: '证件类型不在清单里',
  ERR_DOC_NOT_FOUND: '证件不存在',
  ERR_BAD_COUNTRY: '国家不在清单里（CO/CL/PE）',
  ERR_REGION_HARD_BLOCKED: '该地区被红线硬封锁，不能开放',
  ERR_BAD_HOST: '域名无效',
  ERR_BAD_VERSION: '版本号无效（须为不小于 1 的整数）',
  ERR_BAD_VALUES: '取值格式不正确（须为对象）',
  ERR_BAD_EVENTS: 'events 须为对象',
  ERR_CONFIG_KEY_UNKNOWN: '配置项不存在（不在清单里）',
  ERR_CONFIG_VALUE_EMPTY: '配置值不能为空',
  ERR_CONFIG_KEY_NOT_WRITABLE: '该配置项不能在这里修改（环境变量 / 密钥库 / 专用接口）',
  ERR_CONFIG_INVALID_JSON: '取值不是合法的 JSON',
  ERR_KEY_NOT_IN_CHANNEL: '有配置项不属于该渠道',
  ERR_EVENT_NOT_ALLOWED: '事件不在白名单里',
  ERR_PRIMARY_EVENT: 'FirstOpen 是主转化事件，不能停用',
  ERR_ORIGIN_MISMATCH: 'CORS_ORIGIN 与 PUBLIC_BASE_URL 必须同源（G-78/G-92）',
  ERR_CERT_PARSE: '证书解析失败（须为合法的 X.509 PEM 证书）',
  ERR_PREVIEW_NOT_FOUND: '预览不存在或已过期',
  ERR_MATERIAL_B64: 'content_b64 不是合法的 Base64',
  ERR_CSV_EMPTY: 'CSV 内容不能为空',
  ERR_GROUP_UNKNOWN: '分组不存在',
  ERR_CHANNEL_UNKNOWN: '渠道不存在',
  ERR_ROLE_HIERARCHY: '只有超级管理员可以编辑角色',
  ERR_PROTECTED_TABLE: '该表只能经专用接口改动（G-26）',
  ERR_FIELD_NOT_WRITABLE: '字段不可写（资金/口令列走专用接口）',
  ERR_ADMIN_LOCKED: '账号已因连续失败被临时锁定',
  ERR_REAUTH_FAILED: '管理员密码确认失败',
  ERR_TOKEN_EXPIRED: '登录已过期，请重新登录',
  ERR_FORMAT: '请求格式不正确',
  ERR_CURRENCY: '币种不受支持',
  ERR_FEATURE_RETIRED: '该功能已下线',
  ERR_BANNER_WIPE_NEEDS_CONFIRM: '整批清空 banner 需要显式确认',
  ERR_NOT_MX_BOX: '该盒子没有 MX fair 参数',
  ERR_VAULT_DECRYPT: '密钥解密失败',
  ERR_RANGE_MISS: '开奖区间未命中（内部错误）',
  ERR_ADMIN_BULK_FORBIDDEN: '管理员与权限组不支持批量操作或导入',
  ERR_REQUIRED_FIELD: '缺少必填项',
  ERR_INVALID_REFERENCE: '关联的对象不存在（请检查所填的编号或所属项）',
  ERR_DUPLICATE_VALUE: '取值重复',
  ERR_CONSTRAINT_NOTNULL: '缺少必填项',
  ERR_CONSTRAINT_UNIQUE: '取值重复',
  ERR_CONSTRAINT_PRIMARYKEY: '取值重复',
  ERR_CONSTRAINT_CHECK: '取值不符合约束条件',
  ERR_IN_USE: '存在关联数据，不能删除',
};

/** 常见句式兜底（正则 → 中文模板函数） */
const PATTERNS = [
  [/^Estado actualizado: (\d+) registros$/, (m) => `已更新 ${m[1]} 条记录的状态`],
  [/^Eliminado correctamente: (\d+) registros$/, (m) => `删除成功：${m[1]} 条记录`],
  [/^Actualizado correctamente: (\d+) registros$/, (m) => `更新成功：${m[1]} 条记录`],
  [/^Importación completa: (\d+) con éxito, (\d+) con error$/, (m) => `导入完成：${m[1]} 条成功，${m[2]} 条失败`],
  [/^Limpieza completa: (\d+) registros eliminados$/, (m) => `清理完成：删除 ${m[1]} 条记录`],
  [/^El archivo supera el límite de tamaño \(máx\. (\d+) MB\)$/, (m) => `文件超过大小上限（最大 ${m[1]} MB）`],
  [/^ERR_BAD_PASSWORD: la nueva contraseña debe tener al menos 8 caracteres$/, () => '新密码至少 8 个字符'],
  [/^ERR_OLD_PASSWORD: la contraseña actual no es correcta$/, () => '当前密码不正确'],
  [/^ERR_SAME_PASSWORD: la nueva contraseña debe ser distinta de la actual$/, () => '新密码不能与当前密码相同'],
  [/^¿Eliminar este registro\?$/, () => '确定删除这条记录？'],
  [/^Sin permiso para ([\w.]+)$/, (m) => `没有 ${m[1]} 的权限`],
  [/^(\w+) es una tabla de solo lectura$/, (m) => `${m[1]} 是只读表，不能在这里修改`],
  [/^(\w+): la tasa de reciclaje debe ser 8000\.\.9200 bps \(línea roja N06\/G-28\)$/, (m) => `${m[1]}：回购率须在 8000–9200 bps（红线 N06/G-28）`],
  [/^Canal desconocido: (.+)$/, (m) => `未知渠道：${m[1]}`],
  [/^(\w+): el límite no puede quedar por debajo de la línea roja MX\$([\d.]+)/, (m) => `${m[1]}：限额不得低于红线 MX$${m[2]}`],
  [/^Criterios de publicación no cumplidos: (.+)$/, (m) => `上架条件不满足：${zhDesc(m[1])}`],
  [/^EV inv[áa]lido:\s*(.+)$/, (m) => `期望价值校验未通过：${zhDesc(m[1])}`],
  [/^EV tras reciclaje sobre el tope:\s*(.+)$/, (m) => `回购后期望超过上限：${zhDesc(m[1])}`],
  // V07：上架阻断面板句式（admin-assets blockers 拼接形态）
  [/^Suma de probabilidades\s*(\d+)\s*≠\s*10000$/, (m) => `概率总和 ${m[1]} ≠ 10000`],
  [/^(\d+)\s*premios sin fuente de valor:\s*(.+)$/, (m) => `${m[1]} 个奖品缺少估值来源（goods_id：${m[2]}）`],
  [/^(\d+)\s*premios sin fuente de valor$/, (m) => `${m[1]} 个奖品缺少估值来源`],
  [/^(\d+)\s*slots sin imagen de premio$/, (m) => `${m[1]} 个槽位缺奖品图`],
  [/^(\d+)\s*slots con mx_meta ausente\/dañado$/, (m) => `${m[1]} 个槽位 mx_meta 缺失/损坏`],
  [/^(\d+)\s*slots con valor ≠ msrp del premio$/, (m) => `${m[1]} 个槽位面值 ≠ 奖品估值`],
  [/^([A-Z]{3}): (.+)$/, (m) => `${m[1]}（区）不可开放：${m[2]}`],
];

/**
 * 西语片段 → 中文（用于 ERR_XXX 冒号后的说明与守卫原因）。带捕获组的规则保留字段名 / 数值。
 * 错误码前缀写成可选：同一段原因既会单独出现，也会嵌在另一条消息里。
 */
const FRAGMENTS = [
  // 上架守卫的外壳与直接原因（admin-mx evReject）
  [/Guardado rechazado \(línea roja A2\) — /g, ''],
  [/Criterios de publicación no cumplidos: /g, '上架条件不满足：'],
  [/falta mx\.price_cents/g, '缺少 MX 售价'],
  [/sin slots en venta/g, '没有在售槽位'],
  // 公平性校验的原因（services/fair）
  [/(?:ERR_RTP_INPUT: )?price debe ser un número positivo/g, '售价必须是正数'],
  [/(?:ERR_EMPTY_ITEMS: )?la loot table no puede estar vacía/g, '没有槽位'],
  [/(?:ERR_ODDS_SUM: )?Σodds_bps=(\d+) debe ser exactamente 10000/g, '概率总和 $1 ≠ 10000'],
  [/(?:ERR_EV_BELOW_PRICE: )?EV=(\d+) < price=(\d+)/g, '期望价值 $1 低于售价 $2'],
  [/(?:ERR_RECYCLE_EV_OVER_CAP: )?el valor esperado tras reciclaje (\d+) supera el tope (\d+) \(precio×95%\)/g, '回购后期望 $1 超过上限 $2（售价 × 95%）'],
  // 估值来源（admin-mx / goods-msrp）
  [/^estos premios no tienen fuente de valor: (.+)$/, '奖品 ID：$1'],
  [/^el valor del slot no coincide con el valor de referencia del premio \(slots: (.+)\)$/, '槽位 ID：$1'],
  // 「字段 + 须为…」类校验：保留字段名
  [/^(\w+) fee\/min deben ser enteros no negativos$/, '$1 的运费 / 最低金额须为非负整数'],
  [/^(\w+) debe ser un entero no negativo \(centavos\)$/, '$1 须为非负整数（单位：分）'],
  [/^(\w+) debe ser un entero no negativo \(días\)$/, '$1 须为非负整数（单位：天）'],
  [/^(\w+) debe ser un número no negativo$/, '$1 须为非负数'],
  [/^(\w+) debe ser un entero no negativo$/, '$1 须为非负整数'],
  [/^(\w+) debe ser un número positivo$/, '$1 须为正数'],
  [/^(\w+) debe ser un entero positivo$/, '$1 须为正整数'],
  [/^(\w+) es obligatorio$/, '缺少 $1'],
  [/^debe ser un entero no negativo$/, '须为非负整数'],
  [/^([A-Z][A-Z0-9_]+) debe ser una URL http\(s\) absoluta$/, '$1 必须是绝对的 http(s) 地址'],
  // 配置中心（admin-config-center）
  [/^CORS_ORIGIN \((.+)\) debe ser el mismo host que PUBLIC_BASE_URL \((.+)\) — misma fuente/, 'CORS_ORIGIN（$1）与 PUBLIC_BASE_URL（$2）的主机不一致'],
  [/^certificado ilegible/, '证书无法读取'],
  [/^claves ajenas al canal/, '不属于该渠道的配置项'],
  [/^evento fuera de lista blanca/, '不在白名单里的事件'],
  [/^valores con formato inválido/, '取值格式不正确'],
  // 出金重试 / 状态流转 / 地区（admin-mx）
  [/^status=(\S+) — solo se puede reintentar una orden approved$/, '当前状态 $1（须为已批准）'],
  [/^provider_status=(\S+) — solo failed\/retryable pueden reintentarse$/, '通道状态 $1（须为失败或可重试）'],
  [/^(.+) → paid$/, '当前状态 $1，不能标记为已付款'],
  [/^(.+) no puede habilitarse \(línea roja\)$/, '以下地区不能开放：$1'],
  [/^supera el límite por operación$/, '超过单笔发放限额'],
  [/^supera el límite diario$/, '超过单日发放限额'],
  // 登录锁定（admin.js，字符串拼接形态）
  [/^Cuenta bloqueada temporalmente por intentos fallidos\. Intenta de nuevo en (\d+) segundos\.$/, '请在 $1 秒后重试'],
  [/^Cuenta bloqueada temporalmente por intentos fallidos\. Intenta de nuevo en (\d+) minutos\.$/, '请在 $1 分钟后重试'],
];

/** 西语常用词（整词）；说明里出现两个及以上即视为没译出 */
const SPANISH_WORDS = new Set(('el la los las de del un una es son esta este está ya no lo se su sus al que con para por en ' +
  'debe deben ser puede pueden solo requiere inválido válida válidos válidas válido obligatorio obligatoria ' +
  'obligatorios obligatorias desconocido desconocida desconocid existe faltan falta formato entero número registros ' +
  'registro permiso permisos sesión contraseña inicia nuevo nueva mismo misma esperado desde entre contra ' +
  'bajo sobre como cada todo toda todos todas otro otra sin grupo canal documento inexistente imagen concurrencia ' +
  'borrado ancho alto').split(' '));

/** 说明里是否仍是没译出的西语：带重音字母 / 倒问号，或出现两个及以上西语常用词 */
function isForeign(text) {
  const s = String(text || '');
  if (!s) return false;
  if (/[áéíóúñÁÉÍÓÚÑ¿¡]/.test(s)) return true;
  let hits = 0;
  for (const w of s.toLowerCase().match(/[a-zà-ÿ]+/g) || []) if (SPANISH_WORDS.has(w)) hits++;
  return hits >= 2;
}

/**
 * ERR_XXX 冒号后的说明 → 中文。多条原因按分号拆开逐条译；译完仍含西语的那条不展示
 * （错误码的中文释义已说明问题，不把看不懂的原文透传给运营）。
 */
function zhDesc(desc) {
  return String(desc || '')
    .split(/;\s*/)
    .map((part) => {
      let out = part.trim();
      for (const [re, to] of FRAGMENTS) out = out.replace(re, to);
      return out;
    })
    .filter((part) => part && !isForeign(part))
    .join('；');
}

/**
 * 后台消息中文化入口。
 * @param {string} msg - API 返回的原始 msg（可能西语/ERR_XXX/中文）
 * @returns {string} 中文消息；未命中时原样返回（调用方可加标记）
 */
function adminMsgZh(msg) {
  if (!msg) return msg;
  const s = String(msg);
  if (EXACT[s]) return EXACT[s];
  // ERR_XXX: description 形态
  const errMatch = s.match(/^(ERR_[A-Z0-9_]+):\s*(.*)$/);
  if (errMatch && ERR_MAP[errMatch[1]]) {
    const desc = zhDesc(errMatch[2]);
    return ERR_MAP[errMatch[1]] + (desc ? '：' + desc : '');
  }
  if (ERR_MAP[s]) return ERR_MAP[s];
  for (const [re, fn] of PATTERNS) {
    const m = s.match(re);
    if (m) return fn(m);
  }
  // 清单外的 ERR_BAD_<字段名>（admin-mx 按字段拼的错误码）：字段名 + 译出的说明
  const badField = s.match(/^ERR_BAD_([A-Z0-9_]+):\s*(.*)$/);
  if (badField) {
    const desc = zhDesc(badField[2]);
    return badField[1].toLowerCase() + (desc ? '：' + desc : ' 无效');
  }
  return s;
}

/** 是否已经映射成功（供拦截器决定是否加 [ES] 标记） */
function isMapped(original, translated) {
  return original === translated ? false : true;
}

export { adminMsgZh, isMapped, EXACT, ERR_MAP };
