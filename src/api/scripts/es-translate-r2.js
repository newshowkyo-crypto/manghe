// es 化二轮收敛（任务卡 C06 / K18/K19 后继）：registry/pages.js 精确映射 + 精确行级替换
// 用法：node scripts/es-translate-r2.js；幂等
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../../..');
const PAGES = path.join(REPO, 'base/src/admin/src/registry/pages.js');

// ---- 1) registry/pages.js：MX 组菜单名 + 全部 zh name/module 行级映射 ----
const PAGE_NAME_MAP = {
  'MX支付通道配置': 'Canales de pago MX',
  'MX回收率表': 'Tasas de reciclaje MX',
  'MX EV 审计': 'Auditoría EV MX',
  'MX 活动管理': 'Campañas MX',
  'MX 裂变佣金': 'Comisiones de agencia MX',
  'MX 追踪配置': 'Configuración de tracking MX',
  'MX 推广链接': 'Enlaces promocionales MX',
  'MX 归因报表': 'Reportes de atribución MX',
  'MX 风控': 'Riesgo MX',
  'MX 支付通道配置': 'Canales de pago MX',
  'MX 素材导出': 'Generador de creativos MX',
  '基础参数配置': 'Configuración básica',
  '海外改造总览': 'Resumen de adaptación',
  '海外站点配置': 'Configuración del sitio',
  '后台参数设置': 'Parámetros del sistema',
  '商城分类': 'Categorías de tienda',
  '商品列表': 'Lista de productos',
  '专属商城': 'Tienda de puntos',
  '积分商品分类': 'Categorías de puntos',
};

function fixPagesRegistry() {
  let s = fs.readFileSync(PAGES, 'utf-8');
  let n = 0;
  for (const [zh, es] of Object.entries(PAGE_NAME_MAP)) {
    if (s.includes(zh)) { s = s.split(zh).join(es); n++; }
  }
  // module 字段
  s = s.split("module: '系统设置'").join("module: 'Sistema'");
  s = s.split("module: '会员管理'").join("module: 'Miembros'");
  s = s.split("module: '订单管理'").join("module: 'Pedidos'");
  s = s.split("module: '商品管理'").join("module: 'Productos'");
  s = s.split("module: '营销管理'").join("module: 'Marketing'");
  s = s.split("module: '财务管理'").join("module: 'Finanzas'");
  s = s.split("module: '风控管理'").join("module: 'Riesgo'");
  s = s.split("module: '内容管理'").join("module: 'Contenido'");
  s = s.split("module: '系统管理'").join("module: 'Sistema'");
  s = s.split("module: '投诉管理'").join("module: 'Quejas'");
  s = s.split("module: '福利管理'").join("module: 'Beneficios'");
  fs.writeFileSync(PAGES, s);
  return n;
}

// ---- 2) admin views：高频 el-label/zh 短语行级映射（增量表，逐轮可扩）----
const VIEW_MAP = {
  'MX 风控阈值': 'Umbrales de riesgo MX',
  '3 规则: ratio primer retiro / multi-cuenta misma fuente / reciclaje anómalo': '3 reglas: ratio primer retiro / multi-cuenta / reciclaje anómalo',
  'Ratio retiro/recarga': 'Ratio retiro/recarga',
  'Días como nuevo': 'Días como nuevo',
  'Límite cuentas misma fuente': 'Límite cuentas misma fuente',
  'Límite reciclajes 24h': 'Límite reciclajes 24h',
  'Ratio reciclaje/apertura': 'Ratio reciclaje/apertura',
  'Alertas (no leídas)': 'Alertas (no leídas)',
  'Liberar comisiones vencidas': 'Liberar comisiones vencidas',
};

function fixViews() {
  const viewsDir = path.join(REPO, 'base/src/admin/src/views');
  let n = 0;
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      const st = fs.statSync(p);
      if (st.isDirectory()) { walk(p); continue; }
      if (!/\.vue$/.test(f)) continue;
      let s = fs.readFileSync(p, 'utf-8');
      let before = s;
      for (const [zh, es] of Object.entries(VIEW_MAP)) {
        if (s.includes(zh)) { s = s.split(zh).join(es); }
      }
      if (s !== before) { fs.writeFileSync(p, s); n++; }
    }
  };
  walk(viewsDir);
  return n;
}

const a = fixPagesRegistry();
const b = fixViews();
console.log(`[es-r2] pages.js 替换 ${a} 组，views 修改 ${b} 文件`);
