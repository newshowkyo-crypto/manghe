/**
 * 通用增删改的可写表白名单（N49 / G-82：与 admin-crud.js 的 ALLOWED_TABLES 保持同一份来源）
 * admin-crud.js require 本文件；PERMISSION_CATALOG（admin-auth.js）也读它生成「表.动作」权限点。
 * 只读表（READONLY_CRUD_TABLES）在 admin-auth.js 的目录构建里被剔除写动作。
 */
module.exports = [
  // 盲盒管理
  'blind_box', 'blind_box_goods', 'blind_box_order', 'blind_box_buy',
  'blind_box_lord_record', 'blind_box_match_guarantee_goods',
  'blind_box_match_probability', 'blind_box_match_win_record',
  'odds_group', 'odds_item', 'probability_version', 'prize_record', 'prize_give_log',
  // 商品管理
  'goods', 'goods_category', 'goods_menu', 'goods_order',
  'integral_goods', 'integral_goods_category', 'integral_points_goods', 'integral_points_goods_category',
  // 客户管理
  'member', 'member_address', 'member_bank', 'member_card', 'member_coupon',
  'member_level', 'member_consumption_level', 'member_tag', 'member_tag_rel',
  'member_qiandao_log', 'money_log', 'popularize_log', 'withdrawal',
  // 订单管理
  'recharge_order',
  // 营销管理
  'coupon_template', 'coupon_shop', 'coupon_integral', 'coupon',
  'card', 'cdkey', 'red_packet', 'sys_reward', 'task', 'newer_present',
  // 系统管理
  'sys_config', 'admin', 'admin_log', 'auth_group',
  'front_button', 'advert', 'agreement', 'notice', 'news', 'news_category',
  'short_link', 'upload_file', 'upload_files', 'app_version',
  'currency', 'currency_rate', 'country_currency', 'exchange_rate',
  'system_bank', 'version_manager',
  'config_website', 'config_overseas', 'config_base', 'config_canshu',
  'config_email', 'config_freight', 'config_upload', 'config_maintenance',
  'config_recharge', 'config_transfer', 'config_qiandao', 'config_fenxiao',
  'config_short_link', 'config_admin_safe',
  // 福利管理
  'welfare_pool', 'welfare_room', 'welfare_room_goods',
  // 风控管理
  'risk_alert', 'risk_settings', 'security_protect_log', 'security_protect_settings',
  'security_log', 'payment_risk_log', 'payment_chargeback_log',
  // 合规管理
  'compliance_region', 'draw_audit',
  // 投诉与售后
  'complaint', 'complaint_reason', 'complaint_message',
  // 其他
  'tower_level', 'tower_levels', 'lord_record', 'ddp_guarantee_goods',
  'ddp_probability', 'ddp_record', 'cooperation', 'cooperation_apply',
  'buy_plan', 'qiandao_log', 'rank_info', 'rank_prize_log',
  'consumption_level', 'idempotency_log',
];
