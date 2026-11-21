// es 化程序化翻译（任务卡 K18/K19）：zh→es 映射表批量替换
// 用法：node scripts/es-translate.js admin|api [--dry]
// admin：registry/pages.js + views/** 中用户可见 zh 字符串；api：MX 路由 msg 字段
const fs = require('fs');
const path = require('path');
const REPO = path.resolve(__dirname, '../../../..');

// ---- zh → es 术语映射（基准：docs/es-MX-术语表.md + 运营上下文直译）----
const ADMIN_MAP = {
  '基础参数配置': 'Configuración básica',
  '海外改造总览': 'Resumen de adaptación',
  '海外站点配置': 'Configuración del sitio',
  '后台参数设置': 'Parámetros del sistema',
  '会员管理': 'Miembros',
  '会员列表': 'Lista de miembros',
  '会员详情': 'Detalle del miembro',
  '订单管理': 'Pedidos',
  '订单列表': 'Lista de pedidos',
  '盲盒管理': 'Cajas misteriosas',
  '商品管理': 'Productos',
  '商品列表': 'Lista de productos',
  '商品分类': 'Categorías',
  '商城分类': 'Categorías de tienda',
  '兑换码': 'Códigos de canje',
  '优惠券': 'Cupones',
  '优惠券模板': 'Plantillas de cupón',
  '营销管理': 'Marketing',
  '财务管理': 'Finanzas',
  '提现管理': 'Retiros',
  '风控管理': 'Riesgo',
  '系统管理': 'Sistema',
  '系统设置': 'Sistema',
  '投诉管理': 'Quejas',
  '福利管理': 'Beneficios',
  '仪表盘': 'Panel',
  '数据统计': 'Estadísticas',
  '支付管理': 'Pagos',
  '日志管理': 'Registros',
  '管理员': 'Administradores',
  '角色管理': 'Roles',
  '权限管理': 'Permisos',
  '签到配置': 'Check-in',
  '签到': 'Check-in',
  '等级配置': 'Niveles',
  '积分配置': 'Puntos',
  '消息推送': 'Notificaciones',
  '公告管理': 'Anuncios',
  '轮播图管理': 'Banners',
  '广告位管理': 'Publicidad',
  '回收率': 'Tasa de reciclaje',
  '回收': 'Reciclaje',
  '提现审核': 'Revisión de retiros',
  '充值记录': 'Historial de recargas',
  '中奖记录': 'Historial de premios',
  '概率配置': 'Probabilidades',
  '奖池': 'Premios',
  '奖品': 'Premios',
  '库存': 'Existencias',
  '上架': 'En venta',
  '下架': 'Fuera de venta',
  '启用': 'Activo',
  '禁用': 'Inactivo',
  '已读': 'Leído',
  '未读': 'No leído',
  '状态': 'Estado',
  '排序': 'Orden',
  '创建时间': 'Creado',
  '更新时间': 'Actualizado',
  '操作': 'Acciones',
  '导出': 'Exportar',
  '导入': 'Importar',
  '新增': 'Nuevo',
  '编辑': 'Editar',
  '删除': 'Eliminar',
  '确认': 'Confirmar',
  '取消': 'Cancelar',
  '保存成功': 'Guardado',
  '操作成功': 'Operación exitosa',
  '操作失败': 'Operación fallida',
  '请选择': 'Selecciona',
  '请输入': 'Escribe',
  '会员ID': 'ID de miembro',
  '手机号': 'Celular',
  '邮箱': 'Correo',
  '昵称': 'Apodo',
  '余额': 'Saldo',
  '积分': 'Puntos',
  '金额': 'Monto',
  '数量': 'Cantidad',
  '类型': 'Tipo',
  '备注': 'Nota',
  '原因': 'Motivo',
  '标题': 'Título',
  '内容': 'Contenido',
  '时间': 'Fecha',
};

const API_MAP = {
  '服务器内部错误': 'Error interno del servidor',
  '未登录': 'No autenticado',
  '账号或密码错误': 'Cuenta o contraseña incorrecta',
  '参数错误': 'Parámetros inválidos',
  '手机号已注册': 'Celular ya registrado',
  '注册成功': 'Registro exitoso',
  '登录成功': 'Inicio de sesión exitoso',
  '充值单不存在': 'Orden de recarga no encontrada',
  '盒子不存在或已下架': 'Caja no encontrada o desactivada',
  '房间不存在': 'Sala no encontrada',
  '盒子未配置 MX fair 参数': 'Caja sin parámetros MX fair',
  '余额不足': 'Saldo insuficiente',
  '物品不存在': 'Premio no encontrado',
  '物品不存在或已处理': 'Premio no encontrado o ya procesado',
  '地址不存在': 'Dirección no encontrada',
  '地址必填': 'Dirección requerida',
  '该奖品不是数字品': 'Este premio no es digital',
  '发码池耗尽，请联系客服补码': 'Agotado el pool de códigos, contacta soporte',
  '验证失败': 'Verificación fallida',
  '签名验证失败': 'Firma inválida',
  '记录不存在': 'Registro no encontrado',
  '佣金记录不存在': 'Registro de comisión no encontrado',
  '已结算不可取消': 'No se puede cancelar un retiro ya liquidado',
};

const target = process.argv[2] || '';
const dry = process.argv.includes('--dry');
if (!['admin', 'api'].includes(target)) {
  console.error('用法: node scripts/es-translate.js admin|api [--dry]');
  process.exit(1);
}

const MAP = target === 'admin' ? ADMIN_MAP : API_MAP;
let count = 0;
const files = [];

function walk(dir, out) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (['node_modules', 'dist', '.git', 'uploads', 'fixtures'].includes(f)) continue;
      walk(p, out);
      continue;
    }
    const norm = p.split('\\').join('/');
    const isTarget = target === 'admin'
      ? /\.vue$|\.js$/.test(f) && (norm.includes('admin/src') || norm.includes('admin\\src'))
      : /routes\/(fair|pay-mx|callback-mx|recycle-mx|cashout|shipping-mx|digital-redeem|pwa-reward|popup-config|track|campaign|battle|battle-royale|upgrade|push)\.js$/.test(norm);
    if (isTarget) out.push(p);
  }
  return out;
}

const list = walk(path.join(REPO, target === 'admin' ? 'base/src/admin/src' : 'base/src/api'), []);
for (const p of list) {
  let src = fs.readFileSync(p, 'utf-8');
  let before = src;
  for (const [zh, es] of Object.entries(MAP)) {
    if (src.includes(zh)) src = src.split(zh).join(es);
  }
  // 追加映射之外的残留：记录但不替换（K19 二轮补）
  if (src !== before) {
    fs.writeFileSync(p, src);
    count++;
    files.push(path.relative(REPO, p).replace(/\\/g, '/'));
  }
}
console.log(`[es-translate ${target}] 修改文件 ${count} 个`);
console.log(files.join('\n'));

