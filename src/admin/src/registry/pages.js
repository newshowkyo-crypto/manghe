/**
 * V6MAX 管理后台页面注册表
 *
 * 93 页全量，每页声明：
 *   - path: 路由路径
 *   - name: 页面Name
 *   - module: 所属模块（用于菜单分组）
 *   - table: 数据库表名（用于通用 CRUD）
 *   - fields: 字段配置（列/表单/筛选）
 *   - type: 'crud' | 'config' | 'dashboard' | 'custom'
 *
 * 通用 CRUD 引擎（CrudEngine.vue）根据此注册表自动渲染：
 *   - 筛选区（search 字段）
 *   - 表格（columns 字段）
 *   - 分页
 *   - Add/Edit/Delete
 *   - Export
 */

// 通用字段
const F = {
  id: { label: 'ID', prop: 'id', type: 'number', column: true, form: false, search: false },
  name: { label: 'Name', prop: 'name', type: 'text', column: true, form: true, search: true },
  status: { label: 'Status', prop: 'status', type: 'switch', column: true, form: true, search: true, options: [{ label: 'Enabled', value: 1 }, { label: 'Disabled', value: 0 }] },
  sort: { label: 'Sort', prop: 'sort', type: 'number', column: true, form: true, search: false },
  created_at: { label: 'Created At', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  updated_at: { label: 'Updated At', prop: 'updated_at', type: 'datetime', column: true, form: false, search: false },
}

// 93 页注册表
export const PAGES = [
  // ==================== MX Management（J18） ====================
  { path: '/mx/uif_reports', name: 'Avisos UIF', module: 'MX Management', type: 'custom', component: 'mx/MxUifReports' },
  { path: '/mx/kyc_review', name: 'Verificación de identidad', module: 'MX Management', type: 'custom', component: 'mx/MxKycReview' },
  { path: '/mx/cashout_review', name: 'Revisión de retiros', module: 'MX Management', type: 'custom', component: 'mx/MxCashoutReview' },
  { path: '/mx/shipping_desk', name: 'Envíos', module: 'MX Management', type: 'custom', component: 'mx/MxShippingDesk' },
  { path: '/mx/recycle_rates', name: 'MXTasa de reciclaje表', module: 'MX Management', type: 'custom', component: 'mx/MxRecycleRates' },
  { path: '/mx/ev_audit', name: 'Auditoría EV MX', module: 'MX Management', type: 'custom', component: 'mx/MxEvAudit' },
  { path: '/mx/campaign_admin', name: 'Campañas MX', module: 'MX Management', type: 'custom', component: 'mx/MxCampaignAdmin' },
  { path: '/mx/agency_admin', name: 'Comisiones de agencia MX', module: 'MX Management', type: 'custom', component: 'mx/MxAgencyAdmin' },
  { path: '/mx/track_settings', name: 'Configuración de tracking MX', module: 'MX Management', type: 'custom', component: 'mx/TrackSettings' },
  { path: '/mx/track_links', name: 'Enlaces promocionales MX', module: 'MX Management', type: 'custom', component: 'mx/TrackLinks' },
  { path: '/mx/creative', name: 'Generador de creativos MX', module: 'MX Management', type: 'custom', component: 'mx/CreativeStudio' },
  { path: '/mx/region_overview', name: 'Regiones y Monedas', module: 'MX Management', type: 'custom', component: 'mx/RegionOverview' },
  { path: '/mx/banner_config', name: 'Banners Home', module: 'MX Management', type: 'custom', component: 'mx/BannerConfig' },
  { path: '/mx/box_meta', name: 'Meta de productos MX', module: 'MX Management', type: 'custom', component: 'mx/MxBoxMeta' },
  { path: '/mx/digital_codes', name: 'Códigos digitales', module: 'MX Management', type: 'custom', component: 'mx/MxDigitalCodes' },
  { path: '/mx/risk_rules', name: 'Riesgo MX', module: 'MX Management', type: 'custom', component: 'mx/RiskRules' },
  { path: '/mx/wallet_grant', name: 'Abono de saldo', module: 'MX Management', type: 'custom', component: 'mx/MxWalletGrant' },
  { path: '/mx/track_reports', name: 'Reportes de atribución MX', module: 'MX Management', type: 'custom', component: 'mx/TrackReports' },
  // ==================== Dashboard ====================
  { path: '/dashboard', name: 'Dashboard', module: 'Dashboard', type: 'dashboard', component: 'Dashboard' },

  // ==================== Sistema ====================
  { path: '/config/website', name: 'Configuración básica', module: 'System Settings', type: 'custom', component: 'config/WebsiteConfig' },
  { path: '/config/overseas_overview', name: 'Resumen de adaptación', module: 'System Settings', type: 'dashboard', component: 'config/OverseasOverview' },
  { path: '/config/overseas', name: 'Configuración del sitio', module: 'System Settings', type: 'custom', component: 'config/OverseasConfig' },
  { path: '/config/base', name: 'Parámetros del sistema', module: 'System Settings', type: 'config', table: 'config_base', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/canshu', name: '系统参数设置', module: 'System Settings', type: 'config', table: 'config_canshu', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/email', name: 'Correo发信设置', module: 'System Settings', type: 'config', table: 'config_email', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/freight', name: '物流报价设置', module: 'System Settings', type: 'config', table: 'config_freight', fields: [
    { label: 'Region', prop: 'region', type: 'text', column: true, form: true, search: true },
    { label: 'Quote', prop: 'price', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/upload', name: '图Stock储配置', module: 'System Settings', type: 'config', table: 'config_upload', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/maintenance', name: '平台紧急维护', module: 'System Settings', type: 'config', table: 'config_maintenance', fields: [
    { label: '维护Status', prop: 'enabled', type: 'switch', column: true, form: true, search: false },
    { label: '维护信息', prop: 'message', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/recharge', name: '充值Amount配置', module: 'System Settings', type: 'config', table: 'config_recharge', fields: [
    { label: '档位Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: '赠送', prop: 'bonus', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/transfer', name: 'Premios转赠设置', module: 'System Settings', type: 'config', table: 'config_transfer', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/bank', name: '系统银行管理', module: 'System Settings', type: 'crud', table: 'system_bank', fields: [
    { label: '银行Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '银行代码', prop: 'code', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/config/qiandao', name: 'Check-in奖励设置', module: 'System Settings', type: 'config', table: 'config_qiandao', fields: [
    { label: 'Check-in天数', prop: 'day', type: 'number', column: true, form: true, search: false },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/fenxiao', name: '分销参数设置', module: 'System Settings', type: 'config', table: 'config_fenxiao', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/short_link', name: '活码Sistema', module: 'System Settings', type: 'config', table: 'config_short_link', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/admin_safe', name: '后台Actions验证', module: 'System Settings', type: 'config', table: 'config_admin_safe', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/sys_data_del', name: '系统数据清理', module: 'System Settings', type: 'custom', component: 'config/DataClean' },

  // ==================== 合规 ====================
  { path: '/compliance/region_policy', name: '地区合规策略', module: '合规', type: 'crud', table: 'compliance_region', fields: [
    { label: '地区代码', prop: 'region_code', type: 'text', column: true, form: true, search: true },
    { label: '地区Name', prop: 'region_name', type: 'text', column: true, form: true, search: true },
    { label: '合规策略', prop: 'policy', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/compliance/probability_version', name: '概率版本快照', module: '合规', type: 'custom', component: 'config/ProbabilityVersion' },
  { path: '/compliance/draw_audit', name: '开奖记录审计', module: '合规', type: 'crud', table: 'draw_audit', fields: [
    { label: '盲盒ID', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Premios', prop: 'prize_name', type: 'text', column: true, form: false, search: false },
    { label: '概率', prop: 'rate', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 币种 ====================
  { path: '/currency_manage/currency', name: '币种配置', module: '币种', type: 'crud', table: 'currency', fields: [
    { label: '币种代码', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '币种Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '符号', prop: 'symbol', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/currency_manage/country', name: '国家币种配置', module: '币种', type: 'crud', table: 'country_currency', fields: [
    { label: '国家代码', prop: 'country_code', type: 'text', column: true, form: true, search: true },
    { label: '国家Name', prop: 'country_name', type: 'text', column: true, form: true, search: true },
    { label: '币种ID', prop: 'currency_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/currency_manage/rate', name: '汇率配置', module: '币种', type: 'crud', table: 'exchange_rate', fields: [
    { label: '源币种', prop: 'from_currency', type: 'text', column: true, form: true, search: true },
    { label: '目标币种', prop: 'to_currency', type: 'text', column: true, form: true, search: true },
    { label: '汇率', prop: 'rate', type: 'number', column: true, form: true, search: false },
  ]},

  // ==================== Cajas misteriosas ====================
  { path: '/box/list', name: 'Blind Box List', module: 'Blind Box Management', type: 'custom', component: 'box/BoxList' },
  { path: '/box/list_crud', name: '盲盒管理（Cajas）', module: 'Blind Box Management', type: 'crud', table: 'blind_box', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: '名称', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '封面', prop: 'cover_image', type: 'image', column: true, form: true },
    { label: '价格(元)', prop: 'price', type: 'number', column: true, form: true },
    { label: '库存', prop: 'stock', type: 'number', column: true, form: true },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: true },
    { label: '排序', prop: 'sort', type: 'number', column: true, form: true },
    { label: 'extra_config(mx配置JSON)', prop: 'extra_config', type: 'textarea', form: true },
  ] },
  { path: '/box/goods', name: '盲盒商品', module: 'Blind Box Management', type: 'custom', component: 'box/BoxGoods' },
  { path: '/box/goods_crud', name: '盲盒商品管理（Productos）', module: 'Blind Box Management', type: 'crud', table: 'blind_box_goods', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: '盒ID', prop: 'box_id', type: 'number', column: true, form: true, search: true },
    { label: '品名', prop: 'goods_name', type: 'text', column: true, form: true, search: true },
    { label: '商品图', prop: 'goods_image', type: 'image', column: true, form: true },
    { label: '等级', prop: 'goods_level', type: 'text', column: true, form: true },
    { label: '库存', prop: 'stock', type: 'number', column: true, form: true },
    { label: '价值(元)', prop: 'prize_value', type: 'number', column: true, form: true },
    { label: 'mx_meta(JSON)', prop: 'mx_meta', type: 'textarea', form: true },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: true },
    { label: '排序', prop: 'sort', type: 'number', column: true, form: true },
  ] },
  { path: '/box/buy', name: '购买方案', module: 'Blind Box Management', type: 'crud', table: 'blind_box_buy', fields: [
    { label: '盲盒ID', prop: 'box_id', type: 'number', column: true, form: true, search: true },
    { label: '方案Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Price', prop: 'price', type: 'number', column: true, form: true, search: false },
    { label: 'Quantity', prop: 'quantity', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/box/odds_group', name: '概率分组', module: 'Blind Box Management', type: 'crud', table: 'odds_group', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false, search: true },
    { label: '组名', prop: 'name', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/box/prize_record', name: 'Medium奖记录', module: 'Blind Box Management', type: 'crud', table: 'prize_record', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '盲盒ID', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: 'Premios', prop: 'goods_name', type: 'text', column: true, form: false, search: false },
    { label: 'Level', prop: 'goods_level', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/box/prize_give_log', name: '转增记录', module: 'Blind Box Management', type: 'crud', table: 'prize_give_log', fields: [
    { label: '赠出人', prop: 'from_uid', type: 'number', column: true, form: false, search: true },
    { label: '接收人', prop: 'to_uid', type: 'number', column: true, form: false, search: true },
    { label: 'PremiosID', prop: 'prize_id', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/complaint', name: 'Complaints & After-sales', module: '订单', type: 'custom', component: 'order/ComplaintManage' },
  { path: '/box/order', name: '盲盒Lista de pedidos', module: 'Blind Box Management', type: 'crud', table: 'blind_box_order', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Amount', prop: 'total_price', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: '待支付', value: 0 }, { label: '已支付', value: 1 }, { label: '已完成', value: 2 }, { label: '已Cancel', value: 3 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/box/match_probability', name: '对碰Probabilidades', module: 'Blind Box Management', type: 'crud', table: 'blind_box_match_probability', fields: [
    { label: '配置名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '概率', prop: 'rate', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/box/match_win_record', name: '对碰Medium奖记录', module: 'Blind Box Management', type: 'crud', table: 'blind_box_match_win_record', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: '对碰ID', prop: 'match_id', type: 'number', column: true, form: false, search: true },
    { label: 'Premios', prop: 'prize_name', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/box/match_guarantee_goods', name: '对碰次Lista de productos', module: 'Blind Box Management', type: 'crud', table: 'blind_box_match_guarantee_goods', fields: [
    { label: '商品名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '概率', prop: 'rate', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/box/lord_record', name: '领主记录', module: 'Blind Box Management', type: 'crud', table: 'blind_box_lord_record', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '盲盒ID', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: 'PremiosID', prop: 'prize_id', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 爬塔 ====================
  { path: '/general/tower_levels', name: '爬塔配置', module: '爬塔', type: 'crud', table: 'tower_levels', fields: [
    { label: '层数', prop: 'level', type: 'number', column: true, form: true, search: false },
    { label: 'Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '通关概率', prop: 'pass_rate', type: 'number', column: true, form: true, search: false },
    { label: '奖励', prop: 'reward', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},

  // ==================== 订单 ====================
  { path: '/goods/order', name: '发货Lista de pedidos', module: '订单', type: 'crud', table: 'goods_order', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '物流Status', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: '待发货', value: 0 }, { label: '已发货', value: 1 }, { label: '已签收', value: 2 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/recharge', name: '支付Lista de pedidos', module: '订单', type: 'crud', table: 'recharge_order', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: false, search: false },
    { label: '支付Status', prop: 'pay_status', type: 'select', column: true, form: false, search: true, options: [{ label: '待支付', value: 0 }, { label: '已支付', value: 1 }, { label: '已Cancel', value: 2 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 商品 ====================
  { path: '/goods/menu', name: '分类列表', module: '商品', type: 'crud', table: 'goods_menu', fields: [
    { label: '分类名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '父ID', prop: 'parent_id', type: 'number', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/goods/index', name: 'Lista de productos', module: '商品', type: 'crud', table: 'goods', fields: [
    { label:'封面',prop:'cover',type:'image',column:true,form:true,search:false },
    { label: '商品名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Category', prop: 'category_id', type: 'number', column: true, form: true, search: true },
    { label: 'Price', prop: 'price', type: 'number', column: true, form: true, search: false },
    { label: 'Stock', prop: 'stock', type: 'number', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/integral_points_goods', name: 'Tienda de puntos管理', module: '商品', type: 'crud', table: 'integral_points_goods', fields: [
    { label: '商品名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Points', prop: 'points', type: 'number', column: true, form: true, search: false },
    { label: 'Stock', prop: 'stock', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/integral_points_goods_category', name: 'Puntos点Categorías', module: '商品', type: 'crud', table: 'integral_points_goods_category', fields: [
    { label: '分类名', prop: 'name', type: 'text', column: true, form: true, search: true },
    F.status, F.sort,
  ]},

  // ==================== 客户管理 ====================
  { path: '/member/index', name: 'Customer List', module: '客户管理', type: 'custom', component: 'member/MemberList' },
  { path: '/member/level', name: '客户Level', module: '客户管理', type: 'crud', table: 'member_level', fields: [
    { label: 'Level名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '最Low消费', prop: 'min_consume', type: 'number', column: true, form: true, search: false },
    { label: '最High消费', prop: 'max_consume', type: 'number', column: true, form: true, search: false },
    { label: '折扣', prop: 'discount', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/money_log', name: '资金记录', module: '客户管理', type: 'crud', table: 'money_log', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: false, search: false },
    { label: '变动后Balance', prop: 'after_bal', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/qiandao_log', name: 'Check-in记录', module: '客户管理', type: 'crud', table: 'qiandao_log', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Check-in天数', prop: 'day', type: 'number', column: true, form: false, search: false },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/address', name: '收货地址', module: '客户管理', type: 'crud', table: 'member_address', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '收件人', prop: 'consignee', type: 'text', column: true, form: false, search: true },
    { label: '电话', prop: 'mobile', type: 'text', column: true, form: false, search: false },
    { label: '地址', prop: 'detail', type: 'textarea', column: true, form: false, search: false },
  ]},
  { path: '/member/bank', name: '客户收款方式', module: '客户管理', type: 'crud', table: 'member_bank', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '银行', prop: 'bank_name', type: 'text', column: true, form: false, search: false },
    { label: '账号', prop: 'account_no', type: 'text', column: true, form: false, search: false },
  ]},
  { path: '/member/popularize_log', name: '合作团队战绩', module: '客户管理', type: 'crud', table: 'popularize_log', fields: [
    { label: '邀请人ID', prop: 'inviter_id', type: 'number', column: true, form: false, search: true },
    { label: '被邀请人ID', prop: 'invitee_id', type: 'number', column: true, form: false, search: true },
    { label: '收益', prop: 'earn_amount', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/consumption_level', name: '消费等级管理', module: '客户管理', type: 'crud', table: 'consumption_level', fields: [
    { label: '等级名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '消费门槛', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: '返利', prop: 'rebate', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag', name: '标签管理', module: '客户管理', type: 'crud', table: 'member_tag', fields: [
    { label: 'Tag Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Color', prop: 'color', type: 'text', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag_dashboard', name: 'Tag Dashboard', module: '客户管理', type: 'dashboard', component: 'member/TagDashboard' },

  // ==================== 统计 ====================
  { path: '/statistics/overall', name: 'Platform Statistics', module: '统计', type: 'dashboard', component: 'statistics/OverallStatistics' },
  { path: '/statistics/user_game_summary', name: 'User Balance Summary', module: '统计', type: 'dashboard', component: 'statistics/UserGameSummary' },

  // ==================== 消息与活动 ====================
  { path: '/notice', name: '消息列表', module: '消息与活动', type: 'crud', table: 'notice', fields: [
    { label: 'Title', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/sys_reward', name: '活动列表', module: '消息与活动', type: 'crud', table: 'sys_reward', fields: [
    { label: '活动名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: '配置', prop: 'config', type: 'textarea', column: true, form: true, search: false },
    { label: 'Start Time', prop: 'start_at', type: 'datetime', column: true, form: true, search: false },
    { label: 'End Time', prop: 'end_at', type: 'datetime', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/newer/present', name: '一周限定', module: '消息与活动', type: 'crud', table: 'newer_present', fields: [
    { label: 'Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/task', name: '每日必领', module: '消息与活动', type: 'crud', table: 'task', fields: [
    { label: '任务名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '奖励值', prop: 'reward_val', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/cdkey', name: 'Códigos de canje列表', module: '消息与活动', type: 'crud', table: 'cdkey', fields: [
    { label: 'Códigos de canje', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '奖励值', prop: 'reward_val', type: 'number', column: true, form: true, search: false },
    { label: 'Status', prop: 'used', type: 'switch', column: true, form: true, search: true },
  ]},
  { path: '/card', name: '道具卡列表', module: '消息与活动', type: 'crud', table: 'card', fields: [
    { label: '卡名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/member/card', name: '客户道具卡', module: '消息与活动', type: 'crud', table: 'member_card', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '卡ID', prop: 'card_id', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'switch', column: true, form: false, search: false },
  ]},
  { path: '/red_packet', name: '口令专属红包', module: '消息与活动', type: 'crud', table: 'red_packet', fields: [
    { label: '口令', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: '总量', prop: 'total', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 上传与广告 ====================
  { path: '/upload_files', name: '上传文件管理', module: '上传与广告', type: 'crud', table: 'upload_files', fields: [
    { label: '文件名', prop: 'name', type: 'text', column: true, form: false, search: true },
    { label: '路径', prop: 'path', type: 'text', column: true, form: false, search: false },
    { label: '大小', prop: 'size', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/front_button', name: '前端按钮配置', module: '上传与广告', type: 'crud', table: 'front_button', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Tag', prop: 'label', type: 'text', column: true, form: true, search: true },
    { label: 'Link', prop: 'link', type: 'text', column: true, form: true, search: false },
    { label: 'Sort', prop: 'sort', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/news/category', name: '新闻公告分类', module: '上传与广告', type: 'crud', table: 'news_category', fields: [
    { label: '分类名', prop: 'name', type: 'text', column: true, form: true, search: true },
    F.status, F.sort,
  ]},
  { path: '/news', name: '新闻公告列表', module: '上传与广告', type: 'crud', table: 'news', fields: [
    { label: 'Title', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Category', prop: 'category_id', type: 'number', column: true, form: true, search: true },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/advert', name: '广告Image管理', module: '上传与广告', type: 'crud', table: 'advert', fields: [
    { label: '广告名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Image', prop: 'image', type: 'image', column: true, form: true, search: false },
    { label: 'Link', prop: 'link', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/general/short_link', name: '活码管理列表', module: '上传与广告', type: 'crud', table: 'short_link', fields: [
    { label: '码值', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '目标URL', prop: 'target_url', type: 'text', column: true, form: true, search: true },
    { label: '点击数', prop: 'click_count', type: 'number', column: true, form: false, search: false },
    F.status,
  ]},

  // ==================== Cupones ====================
  { path: '/coupon/shop', name: '商城Cupones', module: 'Cupones', type: 'crud', table: 'coupon_shop', fields: [
    { label: '券名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '面额', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: '门槛', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/coupon/integral', name: 'PuntosCupones', module: 'Cupones', type: 'crud', table: 'coupon_integral', fields: [
    { label: '券名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Points', prop: 'points', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/coupon', name: 'Cupones列表', module: 'Cupones', type: 'crud', table: 'coupon', fields: [
    { label: '券名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: '面额', prop: 'amount', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/coupon', name: '客户Cupones', module: 'Cupones', type: 'crud', table: 'member_coupon', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '模板ID', prop: 'template_id', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'switch', column: true, form: false, search: false },
  ]},

  // ==================== 排行 ====================
  { path: '/rank/prize_log', name: '发放记录', module: '排行', type: 'crud', table: 'rank_prize_log', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '奖励值', prop: 'prize_val', type: 'number', column: true, form: false, search: false },
    { label: '排名Date', prop: 'rank_date', type: 'datetime', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/rank/rank_info', name: '日榜管理', module: '排行', type: 'crud', table: 'rank_info', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: '排名', prop: 'rank', type: 'number', column: true, form: false, search: false },
    { label: '数值', prop: 'value', type: 'number', column: true, form: false, search: false },
    { label: 'Date', prop: 'date', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 福利 ====================
  { path: '/welfare_room', name: '福利房管理', module: '福利', type: 'crud', table: 'welfare_room', fields: [
    { label: '房间名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '创建者', prop: 'created_by', type: 'number', column: true, form: false, search: true },
    { label: '最大人数', prop: 'max_members', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'select', column: true, form: true, search: true, options: [{ label: '进行Medium', value: 1 }, { label: '已结束', value: 2 }] },
  ]},
  { path: '/welfare_room_goods', name: '福利房商品', module: '福利', type: 'crud', table: 'welfare_room_goods', fields: [
    { label: '房间ID', prop: 'room_id', type: 'number', column: true, form: false, search: true },
    { label: '商品ID', prop: 'goods_id', type: 'number', column: true, form: false, search: false },
    { label: 'Quantity', prop: 'qty', type: 'number', column: true, form: false, search: false },
  ]},
  { path: '/welfare_pool', name: '福利池管理', module: '福利', type: 'crud', table: 'welfare_pool', fields: [
    { label: 'Premios名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '门槛', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: '当前值', prop: 'current_val', type: 'number', column: true, form: true, search: false },
    { label: 'Status', prop: 'status', type: 'switch', column: true, form: true, search: true },
  ]},

  // ==================== 风控 ====================
  { path: '/risk/dashboard', name: 'Risk Control Dashboard', module: '风控', type: 'dashboard', component: 'risk/RiskDashboard' },
  { path: '/risk/index', name: '总控风险预警', module: '风控', type: 'crud', table: 'risk_alert', fields: [
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: 'Level', prop: 'level', type: 'select', column: true, form: true, search: true, options: [{ label: 'Low', value: 1 }, { label: 'Medium', value: 2 }, { label: 'High', value: 3 }] },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/risk/settings', name: '总控预警设置', module: '风控', type: 'config', table: 'risk_settings', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/security_protect/settings', name: '风控拦截机制', module: '风控', type: 'custom', component: 'config/SecurityProtect' },
  { path: '/security_protect/logs', name: '拦截日志', module: '风控', type: 'crud', table: 'security_protect_log', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: 'Motivo', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_risk_log', name: '支付风控日志', module: '风控', type: 'crud', table: 'payment_risk_log', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: '风险Type', prop: 'risk_type', type: 'text', column: true, form: false, search: true },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_chargeback_log', name: '支付拒付日志', module: '风控', type: 'crud', table: 'payment_chargeback_log', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: '拒付Motivo', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 合作与协议 ====================
  { path: '/cooperation', name: '申请列表', module: '合作与协议', type: 'crud', table: 'cooperation_apply', fields: [
    { label: '申请人', prop: 'applicant', type: 'text', column: true, form: false, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: 'Status', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: '待审核', value: 0 }, { label: '通过', value: 1 }, { label: '拒绝', value: 2 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/agreement', name: '协议列表', module: '合作与协议', type: 'crud', table: 'agreement', fields: [
    { label: '协议名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 系统 ====================
  { path: '/auth_group', name: '管理组设置', module: '系统', type: 'crud', table: 'auth_group', fields: [
    { label: '组名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Permissions', prop: 'rules', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/admin', name: '后台Administradores', module: '系统', type: 'crud', table: 'admin', fields: [
    { label: '用户名', prop: 'username', type: 'text', column: true, form: true, search: true },
    { label: 'Nickname', prop: 'nickname', type: 'text', column: true, form: true, search: false },
    { label: 'Permissions组', prop: 'group_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/admin_log', name: '后台日志列表', module: '系统', type: 'crud', table: 'admin_log', fields: [
    { label: 'AdministradoresID', prop: 'admin_id', type: 'number', column: true, form: false, search: true },
    { label: 'Actions', prop: 'action', type: 'text', column: true, form: false, search: true },
    { label: 'URL', prop: 'url', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/auth', name: 'Permission Management', module: '系统', type: 'custom', component: 'system/AuthManage' },
  { path: '/version_manager', name: '版本管理', module: '系统', type: 'crud', table: 'version_manager', fields: [
    { label: '版本号', prop: 'version', type: 'text', column: true, form: true, search: true },
    { label: '更新说明', prop: 'changelog', type: 'textarea', column: true, form: true, search: false },
    { label: '强制更新', prop: 'force', type: 'switch', column: true, form: true, search: false },
    F.status,
  ]},
]

// 按模块分组（用于菜单）
export const MODULES = {}
for (const p of PAGES) {
  if (!MODULES[p.module]) MODULES[p.module] = []
  MODULES[p.module].push(p)
}

export default PAGES
