/**
 * admin-msg-zh.js — V07（LOOP-V）：后台 API 西语消息 → 中文映射。
 *
 * 规则（约束执行要求 2）：后台管理页看到的 API 错误、权限拒绝、上架阻断原因必须中文，
 * 不得把西语 msg 直接透传到管理界面。前台用户的西语文案不经此映射（走前台本地化链路）。
 *
 * 消费方式：admin/src/utils/api.js 响应拦截器在 toast/confirm 前调 adminMsgZh(msg)；
 * 未命中映射的消息按前缀规则兜底（ERR_XXX 前缀表 / 常见句式），仍不命中则原样展示并附 [ES] 标记
 * （提示运营这是未映射条目，便于补充映射——宁可标记也不静默伪造）。
 */
'use strict';

// 本文件为 API lib/admin-msg-zh.js 的 ESM 副本（由 V07 手工同步；语义须与 API 侧一致）
// 漂移由 tests/admin-msg-zh-parity.test.js 断言


/** 精确映射表（整句） */
const EXACT = {
  // 上传（upload.js）
  'No se subió ningún archivo.': '未收到任何文件。',
  'Tipo de archivo no válido.': '文件类型无效。',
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
  'Caja no encontrada': '盒子不存在',
  'Caja no encontrada o desactivada': '盒子不存在或未上架',
  'Producto no encontrado': '奖品不存在',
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
  // 各路由 catch 分支的统一兜底错误
  'Error interno del servidor': '服务器内部错误，请稍后重试',
  // 上架阻断面板（admin-assets V21/V23：码位形态，文案由前端拼）
  DEMO_MSRP_SOURCE: '存在使用演示估值来源的奖品（占位 URL）——生产前须替换真实溯源。',
    // 上架守卫（admin-mx / goods-msrp / admin-assets）
  'Suma de probabilidades ≠ 10000': '概率总和 ≠ 10000',
  'Sin slots en venta': '没有在售槽位',
  'Falta la portada de la caja': '盒子缺少封面图',
  'Sin precios por país CO/CL/PE (MX normal)': '未配置 CO/CL/PE 国别价（MX 价照常）',
};

/** ERR_XXX 前缀映射（取冒号前码，中文释义；冒号后西语说明被中文释义替代） */
const ERR_MAP = {
  ERR_RATE_OUT_OF_RANGE: '回购率超出区间（须 8000–9200 bps，G-28）',
  ERR_MSRP_SOURCE_REQUIRED: '奖品缺少估值来源（红线 14/G-14）',
  ERR_MSRP_SOURCE_INVALID: '估值来源形式不合法（须绝对 http(s) 链接或 nominal）',
  ERR_MSRP_MISMATCH: '槽位面值与奖品参考估值不一致',
  ERR_EV_BELOW_PRICE: '期望价值低于售价（红线 A2）',
  ERR_EV_INVALID: '期望价值校验未通过',
  ERR_RECYCLE_EV_OVER_CAP: '回购后期望超过售价 95% 上限（G-28）',
  ERR_BAD_PRICE: '价格无效（须为正整数分）',
  ERR_BAD_ITEMS: '槽位数据无效',
  ERR_BAD_ITEM: '槽位条目无效',
  ERR_BAD_ID: 'ID 无效',
  ERR_BAD_MSRP: '估值无效（须非负整数分）',
  ERR_BAD_PARCEL: '包裹尺寸无效（须为正数）',
  ERR_PROTECTED_TABLE: '该表只能经专用接口改动（G-26）',
  ERR_FIELD_NOT_WRITABLE: '字段不可写（资金/口令列走专用接口）',
  ERR_ADMIN_LOCKED: '账号已因连续失败被临时锁定',
  ERR_REAUTH_FAILED: '管理员密码确认失败',
  ERR_TOKEN_EXPIRED: '登录已过期，请重新登录',
  ERR_FORMAT: '请求格式不正确',
  ERR_CURRENCY: '币种不受支持',
  ERR_AMOUNT: '金额无效',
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
  [/^¿Eliminar este registro\?$/, () => '确定删除这条记录？'],
  [/^Canal desconocido: (.+)$/, (m) => `未知渠道：${m[1]}`],
  [/^(\w+): el límite no puede quedar por debajo de la línea roja MX\$([\d.]+)/, (m) => `${m[1]}：限额不得低于红线 MX$${m[2]}`],
  [/^Criterios de publicación no cumplidos: (.+)$/, (m) => `上架条件不满足：${m[1]}`],
  [/^estos premios no tienen fuente de valor: (.+)$/, (m) => `以下奖品缺少估值来源：${m[1]}`],
  [/^ERR_EV_BELOW_PRICE: EV=(\d+) < price=(\d+)/, (m) => `期望价值 ${m[1]} 低于售价 ${m[2]}（红线 A2）`],
  [/^ERR_RECYCLE_EV_OVER_CAP: el valor esperado tras reciclaje (\d+) supera el tope (\d+)/, (m) => `回购后期望 ${m[1]} 超过上限 ${m[2]}`],
  [/^ERR_EV_INVALID: (.+)$/, (m) => `期望价值校验未通过：${m[1]}`],
  // V07：上架阻断面板句式（admin-assets blockers 拼接形态）
  [/^EV inv[áa]lido:\s*(.+)$/, (m) => `期望价值校验未通过：${adminMsgZh(m[1])}`],
  [/^Suma de probabilidades\s*(\d+)\s*≠\s*10000$/, (m) => `概率总和 ${m[1]} ≠ 10000`],
  [/^(\d+)\s*premios sin fuente de valor:\s*(.+)$/, (m) => `${m[1]} 个奖品缺少估值来源（goods_id：${m[2]}）`],
  [/^(\d+)\s*slots sin imagen de premio$/, (m) => `${m[1]} 个槽位缺奖品图`],
  [/^(\d+)\s*slots con mx_meta ausente\/dañado$/, (m) => `${m[1]} 个槽位 mx_meta 缺失/损坏`],
  [/^(\d+)\s*slots con valor ≠ msrp del premio$/, (m) => `${m[1]} 个槽位面值 ≠ 奖品估值`],
  [/^([A-Z]{3}): (.+)$/, (m) => `${m[1]}（区）不可开放：${m[2]}`],
];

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
  const errMatch = s.match(/^(ERR_[A-Z_]+):\s*(.*)$/);
  if (errMatch && ERR_MAP[errMatch[1]]) return ERR_MAP[errMatch[1]] + (errMatch[2] ? '：' + errMatch[2] : '');
  if (ERR_MAP[s]) return ERR_MAP[s];
  for (const [re, fn] of PATTERNS) {
    const m = s.match(re);
    if (m) return fn(m);
  }
  return s;
}

/** 是否已经映射成功（供拦截器决定是否加 [ES] 标记） */
function isMapped(original, translated) {
  return original === translated ? false : true;
}

export { adminMsgZh, isMapped, EXACT, ERR_MAP };
