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
  name: { label: '名称', prop: 'name', type: 'text', column: true, form: true, search: true },
  status: { label: '状态', prop: 'status', type: 'switch', column: true, form: true, search: true, options: [{ label: '启用', value: 1 }, { label: '停用', value: 0 }] },
  sort: { label: '排序', prop: 'sort', type: 'number', column: true, form: true, search: false },
  created_at: { label: 'Fecha de creación', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  updated_at: { label: 'Fecha de actualización', prop: 'updated_at', type: 'datetime', column: true, form: false, search: false },
}

// 93 页注册表
export const PAGES = [
  // ==================== MX Management（J18） ====================
  { path: '/mx/launch_center', name: '运营首页', module: '日常运营', type: 'custom', component: 'mx/MxLaunchCenter' },
  { path: '/mx/publish_blockers', name: '上架检查台', module: '日常运营', type: 'custom', component: 'mx/PublishBlockers' },
  { path: '/mx/asset_library', name: '素材库', module: '日常运营', type: 'custom', component: 'mx/AssetLibrary' },
  { path: '/mx/credentials', name: '真实凭证', module: '日常运营', type: 'custom', component: 'mx/MxCredentialCenter' },
  { path: '/mx/uif_reports', name: 'UIF 申报', module: 'MX 运营', type: 'custom', component: 'mx/MxUifReports' },
  { path: '/mx/kyc_review', name: '身份验证', module: 'MX 运营', type: 'custom', component: 'mx/MxKycReview' },
  { path: '/mx/cashout_review', name: '出金审核', module: 'MX 运营', type: 'custom', component: 'mx/MxCashoutReview' },
  { path: '/mx/shipping_desk', name: '发货管理', module: 'MX 运营', type: 'custom', component: 'mx/MxShippingDesk' },
  { path: '/mx/recycle_rates', name: 'MX 回收率', module: 'MX 运营', type: 'custom', component: 'mx/MxRecycleRates' },
  { path: '/mx/self_exclusion', name: '自助排除', module: 'MX 运营', type: 'custom', component: 'mx/MxSelfExclusion' },
  { path: '/mx/ev_audit', name: 'MX 期望价值审计', module: 'MX 运营', type: 'custom', component: 'mx/MxEvAudit' },
  { path: '/mx/campaign_admin', name: 'MX 活动', module: 'MX 运营', type: 'custom', component: 'mx/MxCampaignAdmin' },
  { path: '/mx/agency_admin', name: 'MX 代理佣金', module: 'MX 运营', type: 'custom', component: 'mx/MxAgencyAdmin' },
  { path: '/mx/track_settings', name: 'MX 归因配置', module: 'MX 运营', type: 'custom', component: 'mx/TrackSettings' },
  { path: '/mx/track_links', name: 'MX 推广链接', module: 'MX 运营', type: 'custom', component: 'mx/TrackLinks' },
  { path: '/mx/creative', name: 'MX 素材生成器', module: 'MX 运营', type: 'custom', component: 'mx/CreativeStudio' },
  { path: '/mx/region_overview', name: '地区与币种', module: 'MX 运营', type: 'custom', component: 'mx/RegionOverview' },
  { path: '/mx/banner_config', name: '首页轮播', module: 'MX 运营', type: 'custom', component: 'mx/BannerConfig' },
  { path: '/mx/box_meta', name: 'MX 盒子元数据', module: 'MX 运营', type: 'custom', component: 'mx/MxBoxMeta' },
  { path: '/mx/digital_codes', name: '数字码库存', module: 'MX 运营', type: 'custom', component: 'mx/MxDigitalCodes' },
  { path: '/mx/risk_rules', name: 'MX 风控', module: 'MX 运营', type: 'custom', component: 'mx/RiskRules' },
  { path: '/mx/wallet_grant', name: '余额补发', module: 'MX 运营', type: 'custom', component: 'mx/MxWalletGrant' },
  { path: '/mx/track_reports', name: 'MX 归因报表', module: 'MX 运营', type: 'custom', component: 'mx/TrackReports' },
  // N46 交易与履约域（只读）：开盒记录 / 回购记录 / 支付流水 / 钱包流水
  { path: '/mx/opens', name: '开箱记录', module: 'MX 运营', type: 'custom', component: 'mx/MxOpens' },
  { path: '/mx/recycles', name: '回购记录', module: 'MX 运营', type: 'custom', component: 'mx/MxRecycles' },
  { path: '/mx/payments', name: '支付记录', module: 'MX 运营', type: 'custom', component: 'mx/MxPayments' },
  { path: '/mx/wallet_ledger', name: '钱包流水', module: 'MX 运营', type: 'custom', component: 'mx/MxWalletLedger' },
  // N47 系统参数：运费 / 出金参数 / 横幅比例 / 客服
  { path: '/mx/system_settings', name: 'MX 系统参数', module: 'MX 运营', type: 'custom', component: 'mx/MxSystemSettings' },
  // LOOP-P 配置中心：readiness 总览 + 配置盘点 + provider 分组状态
  { path: '/mx/config_center', name: '配置中心', module: 'MX 运营', advanced: true, type: 'custom', component: 'mx/MxConfigCenter' },
  { path: '/mx/ops_center', name: '基础设施中心', module: 'MX 运营', advanced: true, type: 'custom', component: 'mx/MxOpsCenter' },
  // ==================== Dashboard ====================
  { path: '/dashboard', name: '首页', module: '首页', type: 'dashboard', component: 'Dashboard' },

  // ==================== Sistema ====================
  { path: '/config/website', name: '基础配置', module: '系统设置', type: 'custom', component: 'config/WebsiteConfig' },
  // N47（G-81）：/config/overseas_overview 移除——页面主体是写死的演示数据（多站点改版进度看板，本站只有 MX 一个站点，无对应事实）
  { path: '/config/overseas', name: '站点配置', module: '系统设置', type: 'custom', component: 'config/OverseasConfig' },
  { path: '/config/base', name: '系统参数', module: '系统设置', type: 'config', table: 'config_base', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/canshu', name: '通用参数', module: '系统设置', type: 'config', table: 'config_canshu', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/email', name: '外发邮件', module: '系统设置', type: 'config', table: 'config_email', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/freight', name: '运费', module: '系统设置', type: 'config', table: 'config_freight', fields: [
    { label: 'Region', prop: 'region', type: 'text', column: true, form: true, search: true },
    { label: '报价', prop: 'price', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/upload', name: '图片存储', module: '系统设置', type: 'config', table: 'config_upload', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/maintenance', name: '紧急维护', module: '系统设置', type: 'config', table: 'config_maintenance', fields: [
    { label: '启用维护', prop: 'enabled', type: 'switch', column: true, form: true, search: false },
    { label: '维护公告', prop: 'message', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/recharge', name: '充值档位', module: '系统设置', type: 'config', table: 'config_recharge', fields: [
    { label: '档位名称', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '金额', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: '赠送', prop: 'bonus', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/transfer', name: '奖品划转', module: '系统设置', type: 'config', table: 'config_transfer', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/bank', name: '系统银行', module: '系统设置', type: 'crud', table: 'system_bank', fields: [
    { label: '银行', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '银行编码', prop: 'code', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/config/qiandao', name: '签到奖励', module: '系统设置', type: 'config', table: 'config_qiandao', fields: [
    { label: '签到天数', prop: 'day', type: 'number', column: true, form: true, search: false },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: true, search: false },
  ]},
  { path: '/config/fenxiao', name: '分销参数', module: '系统设置', type: 'config', table: 'config_fenxiao', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/short_link', name: '短链（配置）', module: '系统设置', type: 'config', table: 'config_short_link', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/admin_safe', name: '操作验证', module: '系统设置', type: 'config', table: 'config_admin_safe', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/config/sys_data_del', name: '数据清理', module: '系统设置', type: 'custom', component: 'config/DataClean' },

  // ==================== 合规 ====================
  { path: '/compliance/region_policy', name: '地区策略', module: '合规', type: 'crud', table: 'compliance_region', fields: [
    { label: '地区代码', prop: 'region_code', type: 'text', column: true, form: true, search: true },
    { label: '地区', prop: 'region_name', type: 'text', column: true, form: true, search: true },
    { label: '策略', prop: 'policy', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/compliance/probability_version', name: '概率快照', module: '合规', type: 'custom', component: 'config/ProbabilityVersion' },
  { path: '/compliance/draw_audit', name: '开奖审计', module: '合规', type: 'crud', table: 'draw_audit', fields: [
    { label: '盒子 ID', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: '用户 ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: '奖品', prop: 'prize_name', type: 'text', column: true, form: false, search: false },
    { label: '概率', prop: 'rate', type: 'number', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 币种 ====================
  { path: '/currency_manage/currency', name: '币种', module: '币种', type: 'crud', table: 'currency', fields: [
    { label: '币种代码', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '币种', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '符号', prop: 'symbol', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/currency_manage/country', name: '国家币种', module: '币种', type: 'crud', table: 'country_currency', fields: [
    { label: '国家代码', prop: 'country_code', type: 'text', column: true, form: true, search: true },
    { label: '国家', prop: 'country_name', type: 'text', column: true, form: true, search: true },
    { label: '币种 ID', prop: 'currency_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/currency_manage/rate', name: '汇率', module: '币种', type: 'crud', table: 'exchange_rate', fields: [
    { label: '源币种', prop: 'from_currency', type: 'text', column: true, form: true, search: true },
    { label: '目标币种', prop: 'to_currency', type: 'text', column: true, form: true, search: true },
    { label: '汇率', prop: 'rate', type: 'number', column: true, form: true, search: false },
  ]},

  // ==================== Cajas misteriosas ====================
  { path: '/box/list', name: '盲盒列表', module: '盲盒管理', type: 'custom', component: 'box/BoxList' },
  { path: '/box/list_crud', name: '盲盒（通用维护）', module: '盲盒管理', type: 'crud', table: 'blind_box', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: '名称', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '封面', prop: 'cover_image', type: 'image', column: true, form: true },
    { label: '价格', prop: 'price', type: 'number', column: true, form: true },
    { label: '库存', prop: 'stock', type: 'number', column: true, form: true },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: true },
    { label: '排序', prop: 'sort', type: 'number', column: true, form: true },
    { label: 'extra_config (JSON MX)', prop: 'extra_config', type: 'textarea', form: true },
  ] },
  { path: '/box/goods', name: '盒内奖品', module: '盲盒管理', type: 'custom', component: 'box/BoxGoods' },
  { path: '/box/goods_crud', name: '盒内奖品（通用维护）', module: '盲盒管理', type: 'crud', table: 'blind_box_goods', fields: [
    { label: 'ID', prop: 'id', type: 'number', column: true, form: false },
    { label: '盒子 ID', prop: 'box_id', type: 'number', column: true, form: true, search: true },
    { label: 'Premio', prop: 'goods_name', type: 'text', column: true, form: true, search: true },
    { label: 'Imagen', prop: 'goods_image', type: 'image', column: true, form: true },
    { label: '等级', prop: 'goods_level', type: 'text', column: true, form: true },
    { label: '库存', prop: 'stock', type: 'number', column: true, form: true },
    { label: 'Valor (centavos)', prop: 'prize_value', type: 'number', column: true, form: true },
    { label: 'mx_meta(JSON)', prop: 'mx_meta', type: 'textarea', form: true },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: true },
    { label: '排序', prop: 'sort', type: 'number', column: true, form: true },
  ] },
  // N46（G-81）：对应已关停功能的本域条目已移除——/box/buy（上游购买方案，本站一次一只）、
  // /box/odds_group（上游概率分组，本站概率走 mx_meta.odds_bps）、/box/prize_give_log（转赠 N04）、
  // /box/order（旧开盒订单 N02）、/box/match_*（对碰 N23）、/box/lord_record（领主 N23）、
  // /general/tower_levels（爬塔 N23）、/goods/order（原商城订单 N04）、/recharge（上游充值 N04）、
  // /integral_points_goods*（积分商城 N22/N02）。新交易页见 MX Management 的 Aperturas/Reciclajes/Pagos/Movimientos。
  { path: '/box/prize_record', name: '奖品记录', module: '盲盒管理', type: 'crud', table: 'prize_record', fields: [
    { label: '用户 ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '盒子 ID', prop: 'box_id', type: 'number', column: true, form: false, search: true },
    { label: '奖品', prop: 'goods_name', type: 'text', column: true, form: false, search: false },
    { label: '等级', prop: 'goods_level', type: 'text', column: true, form: false, search: false },
    { label: '奖品状态', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: '待处理', value: 0 }, { label: '已回购', value: 1 }, { label: '发货中', value: 2 }, { label: '已收货', value: 3 }] },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/complaint', name: '投诉与售后', module: '订单', type: 'custom', component: 'order/ComplaintManage' },

  // ==================== 商品 ====================
  // N47（红线 14/G-35）：估值 msrp_mx 与来源 msrp_source、重量尺寸（迁移 028 列）可编辑；来源守卫在 admin-mx（缺来源/形式不合法/尺寸非正 → 422）
  // 分类列表（/goods/menu）为上游遗留且无消费方，随 N46 的域内清理一并移除
  { path: '/goods/index', name: '奖品库管理', module: '奖品', type: 'custom', component: 'goods/GoodsEditor' },

  // ==================== 客户管理 ====================
  { path: '/member/index', name: '客户列表', module: '客户', type: 'custom', component: 'member/MemberList' },
  { path: '/member/qiandao_log', name: '签到记录', module: '客户', type: 'crud', table: 'qiandao_log', fields: [
    { label: '用户 ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: '签到天数', prop: 'day', type: 'number', column: true, form: false, search: false },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/address', name: '收货地址', module: '客户', type: 'crud', table: 'member_address', fields: [
    { label: '用户 ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '收件人', prop: 'consignee', type: 'text', column: true, form: false, search: true },
    { label: '手机号', prop: 'mobile', type: 'text', column: true, form: false, search: false },
    { label: '地址', prop: 'detail', type: 'textarea', column: true, form: false, search: false },
  ]},
  { path: '/member/bank', name: '客户收款账户', module: '客户', type: 'crud', table: 'member_bank', fields: [
    { label: '用户 ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '银行', prop: 'bank_name', type: 'text', column: true, form: false, search: false },
    { label: 'Cuenta', prop: 'account_no', type: 'text', column: true, form: false, search: false },
  ]},
  { path: '/member/popularize_log', name: '团队业绩', module: '客户', type: 'crud', table: 'popularize_log', fields: [
    { label: '邀请人 ID', prop: 'inviter_id', type: 'number', column: true, form: false, search: true },
    { label: '被邀人 ID', prop: 'invitee_id', type: 'number', column: true, form: false, search: true },
    { label: '收益', prop: 'earn_amount', type: 'number', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/member/consumption_level', name: '消费等级', module: '客户', type: 'crud', table: 'consumption_level', fields: [
    { label: '等级', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '消费门槛', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: '返利', prop: 'rebate', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag', name: '标签', module: '客户', type: 'crud', table: 'member_tag', fields: [
    { label: '标签名', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '颜色', prop: 'color', type: 'text', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/member/tag_dashboard', name: '标签看板', module: '客户', type: 'dashboard', component: 'member/TagDashboard' },

  // ==================== 统计 ====================
  { path: '/statistics/overall', name: '平台统计', module: '统计', type: 'dashboard', component: 'statistics/OverallStatistics' },
  { path: '/statistics/user_game_summary', name: '余额概览', module: '统计', type: 'dashboard', component: 'statistics/UserGameSummary' },

  // ==================== 消息与活动 ====================
  { path: '/notice', name: '消息', module: '消息与活动', type: 'crud', table: 'notice', fields: [
    { label: '标题', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: '内容', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    { label: '类型', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/sys_reward', name: '活动', module: '消息与活动', type: 'crud', table: 'sys_reward', fields: [
    { label: '活动', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '类型', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: '配置', prop: 'config', type: 'textarea', column: true, form: true, search: false },
    { label: '开始时间', prop: 'start_at', type: 'datetime', column: true, form: true, search: false },
    { label: '结束时间', prop: 'end_at', type: 'datetime', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/newer/present', name: '迎新周', module: '消息与活动', type: 'crud', table: 'newer_present', fields: [
    { label: 'Name', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '奖励', prop: 'reward', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/cdkey', name: '兑换码', module: '消息与活动', type: 'crud', table: 'cdkey', fields: [
    { label: '兑换码', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '奖励价值', prop: 'reward_val', type: 'number', column: true, form: true, search: false },
    { label: '状态', prop: 'used', type: 'switch', column: true, form: true, search: true },
  ]},
  { path: '/card', name: '物品卡', module: '消息与活动', type: 'crud', table: 'card', fields: [
    { label: '卡片', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '类型', prop: 'type', type: 'text', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/member/card', name: '客户卡', module: '消息与活动', type: 'crud', table: 'member_card', fields: [
    { label: '用户 ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de tarjeta', prop: 'card_id', type: 'number', column: true, form: false, search: false },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: false, search: false },
  ]},
  { path: '/red_packet', name: '关键词红包', module: '消息与活动', type: 'crud', table: 'red_packet', fields: [
    { label: '关键词', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '金额', prop: 'amount', type: 'number', column: true, form: true, search: false },
    { label: 'Total', prop: 'total', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 上传与广告 ====================
  { path: '/upload_files', name: '已上传文件', module: '内容与广告', type: 'crud', table: 'upload_files', fields: [
    { label: '文件', prop: 'name', type: 'text', column: true, form: false, search: true },
    { label: '路径', prop: 'path', type: 'text', column: true, form: false, search: false },
    { label: '大小', prop: 'size', type: 'number', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/front_button', name: '前台按钮', module: '内容与广告', type: 'crud', table: 'front_button', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: 'Tag', prop: 'label', type: 'text', column: true, form: true, search: true },
    { label: '链接', prop: 'link', type: 'text', column: true, form: true, search: false },
    { label: 'Sort', prop: 'sort', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/news/category', name: '新闻分类', module: '内容与广告', type: 'crud', table: 'news_category', fields: [
    { label: '分类', prop: 'name', type: 'text', column: true, form: true, search: true },
    F.status, F.sort,
  ]},
  { path: '/news', name: '新闻', module: '内容与广告', type: 'crud', table: 'news', fields: [
    { label: '标题', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: 'Category', prop: 'category_id', type: 'number', column: true, form: true, search: true },
    { label: '内容', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/advert', name: '广告', module: '内容与广告', type: 'crud', table: 'advert', fields: [
    { label: '广告', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '图片', prop: 'image', type: 'image', column: true, form: true, search: false },
    { label: '链接', prop: 'link', type: 'text', column: true, form: true, search: false },
    F.status, F.sort,
  ]},
  { path: '/general/short_link', name: '短链', module: '内容与广告', type: 'crud', table: 'short_link', fields: [
    { label: '代码', prop: 'code', type: 'text', column: true, form: true, search: true },
    { label: '目标链接', prop: 'target_url', type: 'text', column: true, form: true, search: true },
    { label: '点击数', prop: 'click_count', type: 'number', column: true, form: false, search: false },
    F.status,
  ]},

  // ==================== Cupones ====================

  // ==================== 排行 ====================
  { path: '/rank/prize_log', name: '排名发放', module: '排行', type: 'crud', table: 'rank_prize_log', fields: [
    { label: '用户 ID', prop: 'member_id', type: 'number', column: true, form: false, search: true },
    { label: '奖励价值', prop: 'prize_val', type: 'number', column: true, form: false, search: false },
    { label: 'Fecha de ranking', prop: 'rank_date', type: 'datetime', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/rank/rank_info', name: '每日排名', module: '排行', type: 'crud', table: 'rank_info', fields: [
    { label: '用户 ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: 'Posición', prop: 'rank', type: 'number', column: true, form: false, search: false },
    { label: '价值', prop: 'value', type: 'number', column: true, form: false, search: false },
    { label: 'Date', prop: 'date', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 福利 ====================
  { path: '/welfare_room', name: '福利房', module: '福利', type: 'crud', table: 'welfare_room', fields: [
    { label: '房间', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '创建者', prop: 'created_by', type: 'number', column: true, form: false, search: true },
    { label: '人数上限', prop: 'max_members', type: 'number', column: true, form: false, search: false },
    { label: '状态', prop: 'status', type: 'select', column: true, form: true, search: true, options: [{ label: '进行中', value: 1 }, { label: '已结束', value: 2 }] },
  ]},
  { path: '/welfare_room_goods', name: '房内物品', module: '福利', type: 'crud', table: 'welfare_room_goods', fields: [
    { label: 'ID de sala', prop: 'room_id', type: 'number', column: true, form: false, search: true },
    { label: 'ID de premio', prop: 'goods_id', type: 'number', column: true, form: false, search: false },
    { label: 'Quantity', prop: 'qty', type: 'number', column: true, form: false, search: false },
  ]},
  { path: '/welfare_pool', name: '福利池', module: '福利', type: 'crud', table: 'welfare_pool', fields: [
    { label: '奖池', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '门槛', prop: 'threshold', type: 'number', column: true, form: true, search: false },
    { label: '当前价值', prop: 'current_val', type: 'number', column: true, form: true, search: false },
    { label: '状态', prop: 'status', type: 'switch', column: true, form: true, search: true },
  ]},

  // ==================== 风控 ====================
  { path: '/risk/dashboard', name: '风险看板', module: '风控', type: 'dashboard', component: 'risk/RiskDashboard' },
  { path: '/risk/index', name: '风险告警', module: '风控', type: 'crud', table: 'risk_alert', fields: [
    { label: '类型', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: '等级', prop: 'level', type: 'select', column: true, form: true, search: true, options: [{ label: '低', value: 1 }, { label: '中', value: 2 }, { label: '高', value: 3 }] },
    { label: '内容', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/risk/settings', name: '告警设置', module: '风控', type: 'config', table: 'risk_settings', fields: [
    { label: '键', prop: 'key', type: 'text', column: true, form: true, search: true },
    { label: '值', prop: 'value', type: 'textarea', column: true, form: true, search: false },
  ]},
  { path: '/security_protect/settings', name: '锁定机制', module: '风控', type: 'custom', component: 'config/SecurityProtect' },
  { path: '/security_protect/logs', name: '锁定日志', module: '风控', type: 'crud', table: 'security_protect_log', fields: [
    { label: '用户 ID', prop: 'user_id', type: 'number', column: true, form: false, search: true },
    { label: '类型', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: '原因', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_risk_log', name: '支付风险日志', module: '风控', type: 'crud', table: 'payment_risk_log', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: '风险类型', prop: 'risk_type', type: 'text', column: true, form: false, search: true },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/security_protect/payment_chargeback_log', name: '支付争议', module: '风控', type: 'crud', table: 'payment_chargeback_log', fields: [
    { label: '订单号', prop: 'order_no', type: 'text', column: true, form: false, search: true },
    { label: '争议原因', prop: 'reason', type: 'text', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},

  // ==================== 合作与协议 ====================
  { path: '/cooperation', name: '申请', module: '合作与文档', type: 'crud', table: 'cooperation_apply', fields: [
    { label: '申请人', prop: 'applicant', type: 'text', column: true, form: false, search: true },
    { label: '类型', prop: 'type', type: 'text', column: true, form: false, search: true },
    { label: '状态', prop: 'status', type: 'select', column: true, form: false, search: true, options: [{ label: '待处理', value: 0 }, { label: '已通过', value: 1 }, { label: '已拒绝', value: 2 }] },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/agreement', name: '法务文档', module: '合作与文档', type: 'crud', table: 'agreement', fields: [
    { label: '类型', prop: 'type', type: 'text', column: true, form: true, search: true },
    { label: '标题', prop: 'title', type: 'text', column: true, form: true, search: true },
    { label: '内容', prop: 'content', type: 'textarea', column: true, form: true, search: false },
    { label: '关键词', prop: 'keyword', type: 'text', column: false, form: true, search: false },
    { label: '排序', prop: 'sort', type: 'number', column: true, form: true, search: false },
    F.status,
  ]},

  // ==================== 系统 ====================
  { path: '/auth_group', name: '权限组', module: '系统', type: 'crud', table: 'auth_group', fields: [
    { label: '组', prop: 'name', type: 'text', column: true, form: true, search: true },
    { label: '权限', prop: 'rules', type: 'textarea', column: true, form: true, search: false },
    F.status,
  ]},
  { path: '/admin', name: '管理员', module: '系统', type: 'crud', table: 'admin', fields: [
    { label: '用户名', prop: 'username', type: 'text', column: true, form: true, search: true },
    { label: '昵称', prop: 'nickname', type: 'text', column: true, form: true, search: false },
    { label: '权限组', prop: 'group_id', type: 'number', column: true, form: true, search: true },
    F.status,
  ]},
  { path: '/admin_log', name: '访问日志', module: '系统', type: 'crud', table: 'admin_log', fields: [
    { label: '管理员 ID', prop: 'admin_id', type: 'number', column: true, form: false, search: true },
    { label: '操作', prop: 'action', type: 'text', column: true, form: false, search: true },
    { label: '链接', prop: 'url', type: 'text', column: true, form: false, search: false },
    { label: '时间', prop: 'created_at', type: 'datetime', column: true, form: false, search: false },
  ]},
  { path: '/auth', name: '权限管理', module: '系统', type: 'custom', component: 'system/AuthManage' },
  { path: '/version_manager', name: '版本', module: '系统', type: 'crud', table: 'version_manager', fields: [
    { label: '版本', prop: 'version', type: 'text', column: true, form: true, search: true },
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
