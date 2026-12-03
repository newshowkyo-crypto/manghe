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
  name: { label: 'Nombre', prop: 'name', type: 'text', column: true, form: true, search: true },
  status: { label: 'Estado', prop: 'status', type: 'switch', column: true, form: true, search: true, options: [{ label: 'Activo', value: 1 }, { label: 'Inactivo', value: 0 }] },
  sort: { label: 'Orden', prop: 'sort', type: 'number', column: true, form: true, search: false },
  created_at: { label: 'Fecha de creación', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  updated_at: { label: 'Fecha de actualización', prop: 'updated_at', type: 'datetime', column: true, form: false, search: false },
}

// 93 页注册表
export const PAGES = [
  // ==================== MX Management（J18） ====================
  { path: '/mx/launch_center', name: 'Inicio operativo', module: 'Operación diaria', type: 'custom', component: 'mx/MxLaunchCenter' },
  { path: '/mx/credentials', name: 'Credenciales reales', module: 'Operación diaria', type: 'custom', component: 'mx/MxCredentialCenter' },
  { path: '/mx/uif_reports', name: 'Avisos UIF', module: 'MX Management', type: 'custom', component: 'mx/MxUifReports' },
  { path: '/mx/kyc_review', name: 'Verificación de identidad', module: 'MX Management', type: 'custom', component: 'mx/MxKycReview' },
  { path: '/mx/cashout_review', name: 'Revisión de retiros', module: 'MX Management', type: 'custom', component: 'mx/MxCashoutReview' },
  { path: '/mx/shipping_desk', name: 'Envíos', module: 'MX Management', type: 'custom', component: 'mx/MxShippingDesk' },
  { path: '/mx/recycle_rates', name: 'Tasas de reciclaje MX', module: 'MX Management', type: 'custom', component: 'mx/MxRecycleRates' },
  { path: '/mx/self_exclusion', name: 'Exclusión voluntaria', module: 'MX Management', type: 'custom', component: 'mx/MxSelfExclusion' },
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
  // N46 交易与履约域（只读）：开盒记录 / 回购记录 / 支付流水 / 钱包流水
  { path: '/mx/opens', name: 'Aperturas', module: 'MX Management', type: 'custom', component: 'mx/MxOpens' },
  { path: '/mx/recycles', name: 'Reciclajes', module: 'MX Management', type: 'custom', component: 'mx/MxRecycles' },
  { path: '/mx/payments', name: 'Pagos', module: 'MX Management', type: 'custom', component: 'mx/MxPayments' },
  { path: '/mx/wallet_ledger', name: 'Movimientos', module: 'MX Management', type: 'custom', component: 'mx/MxWalletLedger' },
  // N47 系统参数：运费 / 出金参数 / 横幅比例 / 客服
  { path: '/mx/system_settings', name: 'Parámetros del sistema MX', module: 'MX Management', type: 'custom', component: 'mx/MxSystemSettings' },
  // LOOP-P 配置中心：readiness 总览 + 配置盘点 + provider 分组状态
  { path: '/mx/config_center', name: 'Centro de configuración', module: 'MX Management', advanced: true, type: 'custom', component: 'mx/MxConfigCenter' },
  { path: '/mx/ops_center', name: 'Centro de infraestructura', module: 'MX Management', advanced: true, type: 'custom', component: 'mx/MxOpsCenter' },
  // ==================== Dashboard ====================
  { path: '/dashboard', name: 'Inicio', module: 'Inicio', type: 'dashboard', component: 'Dashboard' },

  // ==================== Sistema ====================
  { path: '/config/website', name: 'Configuración básica', module: 'System Settings', type: 'custom', component: 'config/WebsiteConfig' },
  // N47（G-81）：/config/overseas_overview 移除——页面主体是写死的演示数据（多站点改版进度看板，本站只有 MX 一个站点，无对应事实）
  { path: '/config/overseas', name: 'Configuración del sitio', module: 'System Settings', type: 'custom', component: 'config/OverseasConfig' },
  { path: '/config/base', name: 'Parámetros del sistema', module: 'System Settings', type: 'config', table: 'config_base', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/canshu', name: 'Parámetros generales', module: 'System Settings', type: 'config', table: 'config_canshu', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/email', name: 'Correo saliente', module: 'System Settings', type: 'config', table: 'config_email', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/freight', name: 'Tarifas de envío', module: 'System Settings', type: 'config', table: 'config_freight', fields: [
    { label: 'Region', prop: 'region', type: 'text', column: true, form: true, search: true },
    { label: 'Quote', prop: 'price', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/upload', name: 'Almacenamiento de imágenes', module: 'System Settings', type: 'config', table: 'config_upload', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/maintenance', name: 'Mantenimiento de emergencia', module: 'System Settings', type: 'config', table: 'config_maintenance', fields: [
    { label: 'Mantenimiento', prop: 'enabled', type: 'switch', column: true, form: true, search: false },
    { label: 'Mensaje de mantenimiento', prop: 'message', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/recharge', name: 'Montos de recarga', module: 'System Settings', type: 'config', table: 'config_recharge', fields: [
    { label: 'Nombre del nivel', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: 'Bonificación', prop: 'bonus', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/transfer', name: 'Traspaso de premios', module: 'System Settings', type: 'config', table: 'config_transfer', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/bank', name: 'Bancos del sistema', module: 'System Settings', type: 'crud', table: 'system_bank', fields: [
    { label: 'Banco', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Código de banco', prop: 'code', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/config/qiandao', name: 'Recompensas de check-in', module: 'System Settings', type: 'config', table: 'config_qiandao', fields: [
    { label: 'Días de check-in', prop: 'day', type: 'number', column: true, form: true, search: false },
    { label: 'Recompensa', prop: 'reward', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/fenxiao', name: 'Parámetros de distribución', module: 'System Settings', type: 'config', table: 'config_fenxiao', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/short_link', name: 'Códigos vivos (config)', module: 'System Settings', type: 'config', table: 'config_short_link', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/admin_safe', name: 'Verificación de acciones', module: 'System Settings', type: 'config', table: 'config_admin_safe', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/sys_data_del', name: 'Limpieza de datos', module: 'System Settings', type: 'custom', component: 'config/DataClean' },

  // ==================== 合规 ====================
  { path: '/compliance/region_policy', name: 'Políticas regionales', module: 'Cumplimiento', type: 'crud', table: 'compliance_region', fields: [
    { label: 'Código de región', prop: 'region_code', type: 'text', column: true, form: true, search: true },
    { label: 'Región', prop: 'region_name', type: 'text', column: true, form: true, search: true },
    { label: 'Política', prop: 'policy', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/compliance/probability_version', name: 'Instantáneas de probabilidades', module: 'Cumplimiento', type: 'custom', component: 'config/ProbabilityVersion' },
  { path: '/compliance/draw_audit', name: 'Auditoría de sorteos', module: 'Cumplimiento', type: 'crud', table: 'draw_audit', fields: [
    { label: 'ID de caja', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Premios', prop: 'prize_name', type: 'text', column: true, form: false, search: false },
    { label: 'Probabilidad', prop: 'rate', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 币种 ====================
  { path: '/currency_manage/currency', name: 'Monedas', module: 'Monedas', type: 'crud', table: 'currency', fields: [
    { label: 'Código de moneda', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: 'Moneda', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Símbolo', prop: 'symbol', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/currency_manage/country', name: 'Monedas por país', module: 'Monedas', type: 'crud', table: 'country_currency', fields: [
    { label: 'Código de país', prop: 'country_code', type: 'text', column: true, form: true, search: true },
    { label: 'País', prop: 'country_name', type: 'text', column: true, form: true, search: true },
    { label: 'ID de moneda', prop: 'currency_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/currency_manage/rate', name: 'Tipos de cambio', module: 'Monedas', type: 'crud', table: 'exchange_rate', fields: [
    { label: 'Moneda origen', prop: 'from_currency', type: 'text', column: true, form: true, search: true },
    { label: 'Moneda destino', prop: 'to_currency', type: 'text', column: true, form: true, search: true },
    { label: 'Tipo de cambio', prop: 'rate', type: 'number', column: true, form: true, search: false },
  ]},

  // ==================== Cajas misteriosas ====================
  { path: '/box/list', name: 'Lista de cajas', module: 'Blind Box Management', type: 'custom', component: 'box/BoxList' },
  { path: '/box/list_crud', name: 'Cajas misteriosas (CRUD)', module: 'Blind Box Management', type: 'crud', table: 'blind_box', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: 'Nombre', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Portada', prop: 'cover_image', type: 'image', column: true, form: true },
    { label: 'Precio', prop: 'price', type: 'number', column: true, form: true },
    { label: 'Existencias', prop: 'stock', type: 'number', column: true, form: true },
    { label: 'Estado', prop: 'status', type: 'switch', column: true, form: true },
    { label: 'Orden', prop: 'sort', type: 'number', column: true, form: true },
    { label: 'extra_config (JSON MX)', prop: 'extra_config', type: 'textarea', form: true },
  ] },
  { path: '/box/goods', name: 'Premios de cajas', module: 'Blind Box Management', type: 'custom', component: 'box/BoxGoods' },
  { path: '/box/goods_crud', name: 'Premios de cajas (CRUD)', module: 'Blind Box Management', type: 'crud', table: 'blind_box_goods', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: 'ID de caja', prop: 'box_id', type: 'number', column: true, form: true, search: true },
    { label: 'Premio', prop: 'goods_name', type: 'text', column: true, form: true, search: true },
    { label: 'Imagen', prop: 'goods_image', type: 'image', column: true, form: true },
    { label: 'Nivel', prop: 'goods_level', type: 'text', column: true, form: true },
    { label: 'Existencias', prop: 'stock', type: 'number', column: true, form: true },
    { label: 'Valor (centavos)', prop: 'prize_value', type: 'number', column: true, form: true },
    { label: 'mx_meta(JSON)', prop: 'mx_meta', type: 'textarea', form: true },
    { label: 'Estado', prop: 'status', type: 'switch', column: true, form: true },
    { label: 'Orden', prop: 'sort', type: 'number', column: true, form: true },
  ] },
  // N46（G-81）：对应已关停功能的本域条目已移除——/box/buy（上游购买方案，本站一次一只）、
  // /box/odds_group（上游概率分组，本站概率走 mx_meta.odds_bps）、/box/prize_give_log（转赠 N04）、
  // /box/order（旧开盒订单 N02）、/box/match_*（对碰 N23）、/box/lord_record（领主 N23）、
  // /general/tower_levels（爬塔 N23）、/goods/order（原商城订单 N04）、/recharge（上游充值 N04）、
  // /integral_points_goods*（积分商城 N22/N02）。新交易页见 MX Management 的 Aperturas/Reciclajes/Pagos/Movimientos。
  { path: '/box/prize_record', name: 'Registro de premios', module: 'Blind Box Management', type: 'crud', table: 'prize_record', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de caja', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: 'Premios', prop: 'goods_name', type: 'text', column: true, form: false, search: false },
    { label: 'Level', prop: 'goods_level', type: 'text', column: true, form: false, search: false },
    { label: 'Estado del premio', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: 'En espera', value: 0 }, { label: 'Reciclado', value: 1 }, { label: 'En envío', value: 2 }, { label: 'Recibido', value: 3 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/complaint', name: 'Quejas y posventa', module: 'Pedidos', type: 'custom', component: 'order/ComplaintManage' },

  // ==================== 商品 ====================
  // N47（红线 14/G-35）：估值 msrp_mx 与来源 msrp_source、重量尺寸（迁移 028 列）可编辑；来源守卫在 admin-mx（缺来源/形式不合法/尺寸非正 → 422）
  // 分类列表（/goods/menu）为上游遗留且无消费方，随 N46 的域内清理一并移除
  { path: '/goods/index', name: 'Lista de productos', module: 'Premios', type: 'crud', table: 'goods', fields: [
    { label:'Portada',prop:'cover',type:'image',column:true,form:true,search:false },
    { label: 'Nombre', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Categoría', prop: 'category_id', type: 'number', column: true, form: true, search: true },
    { label: 'Precio', prop: 'price', type: 'number', column: true, form: true, search: false },
    { label: 'Stock', prop: 'stock', type: 'number', column: true, form: true, search: false },
    { label: 'Valor de referencia (centavos)', prop: 'msrp_mx', type: 'number', column: true, form: true, search: false },
    { label: 'Fuente del valor (http(s) o nominal)', prop: 'msrp_source', type: 'text', column: true, form: true, search: false },
    { label: 'Peso (kg)', prop: 'weight_kg', type: 'number', column: true, form: true, search: false },
    { label: 'Largo (cm)', prop: 'length_cm', type: 'number', column: true, form: true, search: false },
    { label: 'Ancho (cm)', prop: 'width_cm', type: 'number', column: true, form: true, search: false },
    { label: 'Alto (cm)', prop: 'height_cm', type: 'number', column: true, form: true, search: false },
    F.status, F.sort,
  ]},

  // ==================== 客户管理 ====================
  { path: '/member/index', name: 'Lista de clientes', module: 'Clientes', type: 'custom', component: 'member/MemberList' },
  { path: '/member/qiandao_log', name: 'Registros de check-in', module: 'Clientes', type: 'crud', table: 'qiandao_log', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Días de check-in', prop: 'day', type: 'number', column: true, form: false, search: false },
    { label: 'Recompensa', prop: 'reward', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/address', name: 'Direcciones de envío', module: 'Clientes', type: 'crud', table: 'member_address', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Destinatario', prop: 'consignee', type: 'text', column: true, form: false, search: true },
    { label: 'Teléfono', prop: 'mobile', type: 'text', column: true, form: false, search: false },
    { label: 'Dirección', prop: 'detail', type: 'textarea', column: true, form: false, search: false },
  ]},
  { path: '/member/bank', name: 'Cuentas de cobro de clientes', module: 'Clientes', type: 'crud', table: 'member_bank', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Banco', prop: 'bank_name', type: 'text', column: true, form: false, search: false },
    { label: 'Cuenta', prop: 'account_no', type: 'text', column: true, form: false, search: false },
  ]},
  { path: '/member/popularize_log', name: 'Rendimiento de equipo', module: 'Clientes', type: 'crud', table: 'popularize_log', fields: [
    { label: 'ID de invitador', prop: 'inviter_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de invitado', prop: 'invitee_id', type: 'number', column: true, form: false, search: true },
    { label: 'Ganancia', prop: 'earn_amount', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/consumption_level', name: 'Niveles de consumo', module: 'Clientes', type: 'crud', table: 'consumption_level', fields: [
    { label: 'Nivel', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Umbral de consumo', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: 'Reembolso', prop: 'rebate', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag', name: 'Etiquetas', module: 'Clientes', type: 'crud', table: 'member_tag', fields: [
    { label: 'Tag Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Color', prop: 'color', type: 'text', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag_dashboard', name: 'Panel de etiquetas', module: 'Clientes', type: 'dashboard', component: 'member/TagDashboard' },

  // ==================== 统计 ====================
  { path: '/statistics/overall', name: 'Estadísticas de la plataforma', module: 'Estadísticas', type: 'dashboard', component: 'statistics/OverallStatistics' },
  { path: '/statistics/user_game_summary', name: 'Resumen de saldos', module: 'Estadísticas', type: 'dashboard', component: 'statistics/UserGameSummary' },

  // ==================== 消息与活动 ====================
  { path: '/notice', name: 'Mensajes', module: 'Mensajes y campañas', type: 'crud', table: 'notice', fields: [
    { label: 'Title', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/sys_reward', name: 'Campañas', module: 'Mensajes y campañas', type: 'crud', table: 'sys_reward', fields: [
    { label: 'Campaña', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: 'Configuración', prop: 'config', type: 'textarea', column: true, form: true, search: false },
    { label: 'Start Time', prop: 'start_at', type: 'datetime', column: true, form: true, search: false },
    { label: 'End Time', prop: 'end_at', type: 'datetime', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/newer/present', name: 'Semana de bienvenida', module: 'Mensajes y campañas', type: 'crud', table: 'newer_present', fields: [
    { label: 'Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Recompensa', prop: 'reward', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/cdkey', name: 'Códigos de canje', module: 'Mensajes y campañas', type: 'crud', table: 'cdkey', fields: [
    { label: 'Códigos de canje', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: 'Valor de recompensa', prop: 'reward_val', type: 'number', column: true, form: true, search: false },
    { label: 'Status', prop: 'used', type: 'switch', column: true, form: true, search: true },
  ]},
  { path: '/card', name: 'Tarjetas de objeto', module: 'Mensajes y campañas', type: 'crud', table: 'card', fields: [
    { label: 'Tarjeta', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/member/card', name: 'Tarjetas de clientes', module: 'Mensajes y campañas', type: 'crud', table: 'member_card', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de tarjeta', prop: 'card_id', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'switch', column: true, form: false, search: false },
  ]},
  { path: '/red_packet', name: 'Sobres de palabra clave', module: 'Mensajes y campañas', type: 'crud', table: 'red_packet', fields: [
    { label: 'Palabra clave', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: 'Amount', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: 'Total', prop: 'total', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 上传与广告 ====================
  { path: '/upload_files', name: 'Archivos subidos', module: 'Contenidos y anuncios', type: 'crud', table: 'upload_files', fields: [
    { label: 'Archivo', prop: 'name', type: 'text', column: true, form: false, search: true },
    { label: 'Ruta', prop: 'path', type: 'text', column: true, form: false, search: false },
    { label: 'Tamaño', prop: 'size', type: 'number', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/front_button', name: 'Botones del frontal', module: 'Contenidos y anuncios', type: 'crud', table: 'front_button', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Tag', prop: 'label', type: 'text', column: true, form: true, search: true },
    { label: 'Link', prop: 'link', type: 'text', column: true, form: true, search: false },
    { label: 'Sort', prop: 'sort', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/news/category', name: 'Categorías de noticias', module: 'Contenidos y anuncios', type: 'crud', table: 'news_category', fields: [
    { label: 'Categoría', prop: 'name', type: 'text', column: true, form: true, search: true },
    F.status, F.sort,
  ]},
  { path: '/news', name: 'Noticias', module: 'Contenidos y anuncios', type: 'crud', table: 'news', fields: [
    { label: 'Title', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Category', prop: 'category_id', type: 'number', column: true, form: true, search: true },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/advert', name: 'Anuncios', module: 'Contenidos y anuncios', type: 'crud', table: 'advert', fields: [
    { label: 'Anuncio', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Image', prop: 'image', type: 'image', column: true, form: true, search: false },
    { label: 'Link', prop: 'link', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/general/short_link', name: 'Códigos vivos', module: 'Contenidos y anuncios', type: 'crud', table: 'short_link', fields: [
    { label: 'Código', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: 'URL destino', prop: 'target_url', type: 'text', column: true, form: true, search: true },
    { label: 'Clics', prop: 'click_count', type: 'number', column: true, form: false, search: false },
    F.status,
  ]},

  // ==================== Cupones ====================

  // ==================== 排行 ====================
  { path: '/rank/prize_log', name: 'Entregas de ranking', module: 'Rankings', type: 'crud', table: 'rank_prize_log', fields: [
    { label: 'User ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'Valor de recompensa', prop: 'prize_val', type: 'number', column: true, form: false, search: false },
    { label: 'Fecha de ranking', prop: 'rank_date', type: 'datetime', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/rank/rank_info', name: 'Ranking diario', module: 'Rankings', type: 'crud', table: 'rank_info', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Posición', prop: 'rank', type: 'number', column: true, form: false, search: false },
    { label: 'Valor', prop: 'value', type: 'number', column: true, form: false, search: false },
    { label: 'Date', prop: 'date', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 福利 ====================
  { path: '/welfare_room', name: 'Salas de beneficio', module: 'Beneficios', type: 'crud', table: 'welfare_room', fields: [
    { label: 'Sala', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Creador', prop: 'created_by', type: 'number', column: true, form: false, search: true },
    { label: 'Máx. personas', prop: 'max_members', type: 'number', column: true, form: false, search: false },
    { label: 'Status', prop: 'status', type: 'select', column: true, form: true, search: true, options: [{ label: 'En curso', value: 1 }, { label: 'Finalizada', value: 2 }] },
  ]},
  { path: '/welfare_room_goods', name: 'Objetos de salas', module: 'Beneficios', type: 'crud', table: 'welfare_room_goods', fields: [
    { label: 'ID de sala', prop: 'room_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de premio', prop: 'goods_id', type: 'number', column: true, form: false, search: false },
    { label: 'Quantity', prop: 'qty', type: 'number', column: true, form: false, search: false },
  ]},
  { path: '/welfare_pool', name: 'Pozas de beneficio', module: 'Beneficios', type: 'crud', table: 'welfare_pool', fields: [
    { label: 'Poza', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Umbral', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: 'Valor actual', prop: 'current_val', type: 'number', column: true, form: true, search: false },
    { label: 'Status', prop: 'status', type: 'switch', column: true, form: true, search: true },
  ]},

  // ==================== 风控 ====================
  { path: '/risk/dashboard', name: 'Panel de riesgos', module: 'Riesgos', type: 'dashboard', component: 'risk/RiskDashboard' },
  { path: '/risk/index', name: 'Alertas de riesgo', module: 'Riesgos', type: 'crud', table: 'risk_alert', fields: [
    { label: 'Type', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: 'Level', prop: 'level', type: 'select', column: true, form: true, search: true, options: [{ label: 'Low', value: 1 }, { label: 'Medium', value: 2 }, { label: 'High', value: 3 }] },
    { label: 'Content', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/risk/settings', name: 'Ajustes de alertas', module: 'Riesgos', type: 'config', table: 'risk_settings', fields: [
    { label: 'Key', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Value', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/security_protect/settings', name: 'Mecanismo de bloqueo', module: 'Riesgos', type: 'custom', component: 'config/SecurityProtect' },
  { path: '/security_protect/logs', name: 'Bitácora de bloqueos', module: 'Riesgos', type: 'crud', table: 'security_protect_log', fields: [
    { label: 'User ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: 'Motivo', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_risk_log', name: 'Bitácora de riesgo de pago', module: 'Riesgos', type: 'crud', table: 'payment_risk_log', fields: [
    { label: 'Nº de pedido', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: 'Tipo de riesgo', prop: 'risk_type', type: 'text', column: true, form: false, search: true },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_chargeback_log', name: 'Disputas de pago', module: 'Riesgos', type: 'crud', table: 'payment_chargeback_log', fields: [
    { label: 'Nº de pedido', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: 'Motivo de disputa', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 合作与协议 ====================
  { path: '/cooperation', name: 'Solicitudes', module: 'Cooperación y documentos', type: 'crud', table: 'cooperation_apply', fields: [
    { label: 'Solicitante', prop: 'applicant', type: 'text', column: true, form: false, search: true },
    { label: 'Type', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: 'Status', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: 'Pendiente', value: 0 }, { label: 'Aprobada', value: 1 }, { label: 'Rechazada', value: 2 }] },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/agreement', name: 'Documentos legales', module: 'Cooperación y documentos', type: 'crud', table: 'agreement', fields: [
    { label: 'Tipo', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: 'Título', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Contenido', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    { label: 'Palabra clave', prop: 'keyword', type: 'text', column: false, form: true, search: false },
    { label: 'Orden', prop: 'sort', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 系统 ====================
  { path: '/auth_group', name: 'Grupos de permisos', module: 'Sistema', type: 'crud', table: 'auth_group', fields: [
    { label: 'Grupo', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: 'Permissions', prop: 'rules', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/admin', name: 'Administradores', module: 'Sistema', type: 'crud', table: 'admin', fields: [
    { label: 'Usuario', prop: 'username', type: 'text', column: true, form: true, search: true },
    { label: 'Nickname', prop: 'nickname', type: 'text', column: true, form: true, search: false },
    { label: 'Grupo de permisos', prop: 'group_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/admin_log', name: 'Bitácora de accesos', module: 'Sistema', type: 'crud', table: 'admin_log', fields: [
    { label: 'ID de administrador', prop: 'admin_id', type: 'number', column: true, form: false, search: true },
    { label: 'Acción', prop: 'action', type: 'text', column: true, form: false, search: true },
    { label: 'URL', prop: 'url', type: 'text', column: true, form: false, search: false },
    { label: 'Time', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/auth', name: 'Gestión de permisos', module: 'Sistema', type: 'custom', component: 'system/AuthManage' },
  { path: '/version_manager', name: 'Versiones', module: 'Sistema', type: 'crud', table: 'version_manager', fields: [
    { label: 'Versión', prop: 'version', type: 'text', column: true, form: true, search: true },
    { label: 'Notas de versión', prop: 'changelog', type: 'textarea', column: true, form: true, search: false },
    { label: 'Actualización forzosa', prop: 'force', type: 'switch', column: true, form: true, search: false },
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
