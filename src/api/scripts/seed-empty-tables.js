const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * H-06 空表种子数据脚本
 *
 * 为 61 个空表生成演示数据，使后台页面能验证"真实数据"。
 * 规则：
 * - 只填充空表（已有数据的表跳过）
 * - 使用固定 ID，可重复执行（幂等：INSERT OR IGNORE）
 * - 金额单位：分（最小单位）
 * - 不写入 member 余额等敏感业务数据
 *
 * 用法：
 *   node scripts/seed-empty-tables.js [--db <path>] [--dry-run]
 *
 * 默认操作主库；建议先在隔离库验证。
 */
const path = require('path');
const Database = require('better-sqlite3');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dbArgIdx = args.indexOf('--db');
if(dbArgIdx>=0 && require('node:path').resolve(args[dbArgIdx+1])!==r13TestContext.dbPath)throw Error('Explicit --db does not match DB_PATH');
const dbPath=r13TestContext.dbPath;

if (dryRun) {
  console.log(`[dry-run] 目标数据库: ${dbPath}`);
} else {
  console.log(`目标数据库: ${dbPath}`);
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// === 种子数据定义 ===
// 每条：{ table, rows: [...], check: '表名' } —— 仅当表为空时插入
const seeds = [
  // 配置类
  {
    table: 'config_base',
    rows: [
      { key: 'site_name', value: 'V6MAX 潮玩盲盒', group_name: '基础', label: '站点名称' },
      { key: 'site_logo', value: 'https://example.com/logo.png', group_name: '基础', label: '站点LOGO' },
      { key: 'currency_default', value: 'USD', group_name: '基础', label: '默认币种' },
      { key: 'open_register', value: '1', group_name: '基础', label: '开放注册' },
      { key: 'open_demo', value: '1', group_name: '基础', label: '开启试玩' },
    ],
  },
  {
    table: 'config_canshu',
    rows: [
      { key: 'prize_expire_days', value: '30', group_name: '系统', label: '奖品过期天数' },
      { key: 'max_open_per_day', value: '100', group_name: '系统', label: '每日最大开箱数' },
      { key: 'maintenance_mode', value: '0', group_name: '系统', label: '维护模式' },
    ],
  },
  {
    table: 'config_email',
    rows: [
      { key: 'smtp_host', value: 'smtp.example.com', group_name: '邮箱', label: 'SMTP服务器' },
      { key: 'smtp_port', value: '465', group_name: '邮箱', label: 'SMTP端口' },
      { key: 'smtp_user', value: 'noreply@example.com', group_name: '邮箱', label: '发信邮箱' },
      { key: 'smtp_pass', value: '', group_name: '邮箱', label: '发信密码' },
    ],
  },
  {
    table: 'config_freight',
    rows: [
      { region: 'US', price: 990 },
      { region: 'GB', price: 1290 },
      { region: 'DE', price: 1190 },
      { region: 'FR', price: 1290 },
      { region: 'JP', price: 890 },
    ],
  },
  {
    table: 'config_upload',
    rows: [
      { key: 'upload_driver', value: 'local', group_name: '上传', label: '存储驱动' },
      { key: 'max_size', value: '5242880', group_name: '上传', label: '最大上传大小' },
      { key: 'allowed_types', value: 'jpg,jpeg,png,webp', group_name: '上传', label: '允许类型' },
    ],
  },
  {
    table: 'config_maintenance',
    rows: [
      { enabled: 0, message: '系统维护中，请稍后再试' },
    ],
  },
  {
    table: 'config_recharge',
    rows: [
      { name: '小额充值', amount: 1000, bonus: 0 },
      { name: '中额充值', amount: 5000, bonus: 100 },
      { name: '大额充值', amount: 10000, bonus: 300 },
      { name: '超大额充值', amount: 50000, bonus: 2000 },
    ],
  },
  {
    table: 'config_transfer',
    rows: [
      { key: 'transfer_enabled', value: '1', group_name: '转赠', label: '开启转赠' },
      { key: 'transfer_fee_rate', value: '0.05', group_name: '转赠', label: '转赠手续费率' },
      { key: 'transfer_min_amount', value: '100', group_name: '转赠', label: '最小转赠金额' },
    ],
  },
  {
    table: 'system_bank',
    rows: [
      { name: '中国银行', code: 'BOC', status: 1 },
      { name: '工商银行', code: 'ICBC', status: 1 },
      { name: '建设银行', code: 'CCB', status: 1 },
      { name: '招商银行', code: 'CMB', status: 1 },
    ],
  },
  {
    table: 'config_qiandao',
    rows: [
      { day: 1, reward: 50 },
      { day: 2, reward: 60 },
      { day: 3, reward: 70 },
      { day: 4, reward: 80 },
      { day: 5, reward: 90 },
      { day: 6, reward: 100 },
      { day: 7, reward: 200 },
    ],
  },
  {
    table: 'config_fenxiao',
    rows: [
      { key: 'fenxiao_enabled', value: '1', group_name: '分销', label: '开启分销' },
      { key: 'level1_rate', value: '0.10', group_name: '分销', label: '一级返佣比例' },
      { key: 'level2_rate', value: '0.05', group_name: '分销', label: '二级返佣比例' },
      { key: 'min_withdraw', value: '1000', group_name: '分销', label: '最小提现金额' },
    ],
  },
  {
    table: 'config_short_link',
    rows: [
      { key: 'short_link_enabled', value: '1', group_name: '活码', label: '开启活码' },
      { key: 'default_expire_days', value: '30', group_name: '活码', label: '默认过期天数' },
    ],
  },
  {
    table: 'config_admin_safe',
    rows: [
      { key: 'safe_password_enabled', value: '1', group_name: '安全', label: '开启安全密码' },
      { key: 'safe_password', value: '', group_name: '安全', label: '安全密码' },
      { key: 'login_verify_enabled', value: '1', group_name: '安全', label: '登录验证码' },
    ],
  },
  {
    table: 'compliance_region',
    rows: [
      { region_code: 'US', region_name: '美国', policy: '年龄确认+概率公示', status: 1 },
      { region_code: 'GB', region_name: '英国', policy: '年龄确认+概率公示+消费限额', status: 1 },
      { region_code: 'DE', region_name: '德国', policy: '年龄确认+概率公示+禁止快速连抽', status: 1 },
      { region_code: 'FR', region_name: '法国', policy: '年龄确认+概率公示+消费限额', status: 1 },
      { region_code: 'JP', region_name: '日本', policy: '年龄确认+概率公示+景品表示法合规', status: 1 },
    ],
  },
  {
    table: 'draw_audit',
    rows: [
      { box_id: 1, user_id: 1, prize_name: '演示奖品A', rate: 0.05 },
      { box_id: 1, user_id: 2, prize_name: '演示奖品B', rate: 0.03 },
      { box_id: 2, user_id: 3, prize_name: '演示奖品C', rate: 0.02 },
    ],
  },
  {
    table: 'country_currency',
    rows: [
      { country_code: 'US', country_name: '美国', currency_id: 1 },
      { country_code: 'GB', country_name: '英国', currency_id: 1 },
      { country_code: 'DE', country_name: '德国', currency_id: 1 },
      { country_code: 'JP', country_name: '日本', currency_id: 1 },
    ],
  },
  {
    table: 'exchange_rate',
    rows: [
      { from_currency: 'USD', to_currency: 'CNY', rate: 7.25 },
      { from_currency: 'USD', to_currency: 'EUR', rate: 0.92 },
      { from_currency: 'USD', to_currency: 'GBP', rate: 0.79 },
      { from_currency: 'USD', to_currency: 'JPY', rate: 149.50 },
    ],
  },
  {
    table: 'blind_box_buy',
    rows: [
      { box_id: 1, name: '单抽', price: 2990, quantity: 1, status: 1, sort: 1 },
      { box_id: 1, name: '五连抽', price: 13900, quantity: 5, status: 1, sort: 2 },
      { box_id: 1, name: '十连抽', price: 26900, quantity: 10, status: 1, sort: 3 },
    ],
  },
  {
    table: 'blind_box_match_probability',
    rows: [
      { name: '对碰基础概率', rate: 0.30, status: 1 },
      { name: '对碰保底概率', rate: 0.05, status: 1 },
    ],
  },
  {
    table: 'blind_box_match_win_record',
    rows: [
      { user_id: 1, match_id: 1, prize_name: '对碰奖品A' },
      { user_id: 2, match_id: 1, prize_name: '对碰奖品B' },
    ],
  },
  {
    table: 'blind_box_match_guarantee_goods',
    rows: [
      { name: '保底奖品A', rate: 0.5, status: 1, sort: 1 },
      { name: '保底奖品B', rate: 0.3, status: 1, sort: 2 },
      { name: '保底奖品C', rate: 0.2, status: 1, sort: 3 },
    ],
  },
  {
    table: 'blind_box_lord_record',
    rows: [
      { box_id: 1, member_id: 1, prize_id: 1 },
      { box_id: 1, member_id: 2, prize_id: 2 },
    ],
  },
  {
    table: 'tower_levels',
    rows: [
      { level: 1, name: '第一层', pass_rate: 0.90, reward: '铜宝箱', status: 1, sort: 1 },
      { level: 2, name: '第二层', pass_rate: 0.80, reward: '银宝箱', status: 1, sort: 2 },
      { level: 3, name: '第三层', pass_rate: 0.70, reward: '金宝箱', status: 1, sort: 3 },
      { level: 4, name: '第四层', pass_rate: 0.60, reward: '钻石宝箱', status: 1, sort: 4 },
      { level: 5, name: '第五层', pass_rate: 0.50, reward: '传说宝箱', status: 1, sort: 5 },
    ],
  },
  {
    table: 'goods_order',
    rows: [
      { order_no: 'GO20261108001', member_id: 1, goods_id: 1, qty: 1, price: 9900, total: 9900, address_id: 1, status: 0, tracking_no: '' },
      { order_no: 'GO20261108002', member_id: 2, goods_id: 2, qty: 2, price: 5900, total: 11800, address_id: 2, status: 1, tracking_no: 'SF1234567890' },
      { order_no: 'GO20261108003', member_id: 3, goods_id: 3, qty: 1, price: 19900, total: 19900, address_id: 3, status: 2, tracking_no: 'SF0987654321' },
    ],
  },
  {
    table: 'recharge_order',
    rows: [
      { order_no: 'RO20261108001', member_id: 1, amount: 10000, currency: 'USD', pay_channel: 'stripe', pay_status: 1, pay_at: '2026-11-08 10:00:00', extra: '{}', created_at: '2026-11-08 10:00:00' },
      { order_no: 'RO20261108002', member_id: 2, amount: 50000, currency: 'USD', pay_channel: 'paypal', pay_status: 1, pay_at: '2026-11-08 11:00:00', extra: '{}', created_at: '2026-11-08 11:00:00' },
      { order_no: 'RO20261108003', member_id: 3, amount: 20000, currency: 'USD', pay_channel: 'stripe', pay_status: 0, pay_at: null, extra: '{}', created_at: '2026-11-08 12:00:00' },
    ],
  },
  {
    table: 'goods_menu',
    rows: [
      { name: '手办模型', parent_id: 0, status: 1, sort: 1 },
      { name: '潮流玩具', parent_id: 0, status: 1, sort: 2 },
      { name: '数码产品', parent_id: 0, status: 1, sort: 3 },
      { name: '周边服饰', parent_id: 0, status: 1, sort: 4 },
    ],
  },
  {
    table: 'integral_points_goods',
    rows: [
      { name: '积分兑换手办', points: 50000, stock: 100, status: 1 },
      { name: '积分兑换盲盒', points: 20000, stock: 200, status: 1 },
      { name: '积分兑换优惠券', points: 5000, stock: 500, status: 1 },
    ],
  },
  {
    table: 'integral_points_goods_category',
    rows: [
      { name: '手办类', status: 1, sort: 1 },
      { name: '盲盒类', status: 1, sort: 2 },
      { name: '优惠券类', status: 1, sort: 3 },
    ],
  },
  {
    table: 'qiandao_log',
    rows: [
      { user_id: 1, day: 1, reward: 50 },
      { user_id: 2, day: 2, reward: 60 },
      { user_id: 3, day: 3, reward: 70 },
    ],
  },
  {
    table: 'member_bank',
    rows: [
      { member_id: 1, bank_name: '中国银行', account_name: '张三', account_no: '622202******1234', bank_code: 'BOC', country: 'CN', is_default: 1 },
      { member_id: 2, bank_name: '工商银行', account_name: '李四', account_no: '622202******5678', bank_code: 'ICBC', country: 'CN', is_default: 1 },
    ],
  },
  {
    table: 'popularize_log',
    rows: [
      { inviter_id: 1, invitee_id: 2, earn_amount: 500 },
      { inviter_id: 1, invitee_id: 3, earn_amount: 300 },
      { inviter_id: 2, invitee_id: 4, earn_amount: 200 },
    ],
  },
  {
    table: 'consumption_level',
    rows: [
      { name: '青铜', threshold: 0, rebate: 0, status: 1 },
      { name: '白银', threshold: 10000, rebate: 0.01, status: 1 },
      { name: '黄金', threshold: 50000, rebate: 0.02, status: 1 },
      { name: '钻石', threshold: 200000, rebate: 0.05, status: 1 },
    ],
  },
  {
    table: 'member_tag',
    rows: [
      { name: '高价值用户', color: '#F56C6C', sort: 1 },
      { name: '活跃用户', color: '#409EFF', sort: 2 },
      { name: '新用户', color: '#67C23A', sort: 3 },
      { name: '风险用户', color: '#E6A23C', sort: 4 },
    ],
  },
  {
    table: 'notice',
    rows: [
      { title: '系统维护通知', content: '本周日凌晨2点进行系统维护，预计2小时', type: 'system', member_id: 0, is_read: 0 },
      { title: '新功能上线', content: '海外站点配置功能已上线', type: 'feature', member_id: 0, is_read: 0 },
      { title: '活动公告', content: '双11盲盒大促开启', type: 'activity', member_id: 0, is_read: 0 },
    ],
  },
  {
    table: 'sys_reward',
    rows: [
      { name: '新用户注册奖励', type: 'register', config: '{"amount":500}', status: 1, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
      { name: '首充奖励', type: 'first_recharge', config: '{"rate":0.1}', status: 1, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
      { name: '签到奖励', type: 'qiandao', config: '{"base":50}', status: 1, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
    ],
  },
  {
    table: 'newer_present',
    rows: [
      { name: '新手限定盲盒A', reward: 1000, status: 1 },
      { name: '新手限定盲盒B', reward: 2000, status: 1 },
      { name: '新手限定盲盒C', reward: 3000, status: 1 },
    ],
  },
  {
    table: 'task',
    rows: [
      { name: '每日登录', type: 'login', reward_type: 'balance', reward_val: 50, action: 'login', target_val: 1, sort: 1, status: 1 },
      { name: '每日分享', type: 'share', reward_type: 'balance', reward_val: 30, action: 'share', target_val: 1, sort: 2, status: 1 },
      { name: '每日开箱', type: 'open', reward_type: 'balance', reward_val: 100, action: 'open', target_val: 3, sort: 3, status: 1 },
    ],
  },
  {
    table: 'cdkey',
    rows: [
      { code: 'CDK2026A001', reward_type: 'balance', reward_val: 500, total: 100, used: 0, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
      { code: 'CDK2026B002', reward_type: 'coupon', reward_val: 1000, total: 50, used: 0, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
      { code: 'CDK2026C003', reward_type: 'points', reward_val: 2000, total: 200, used: 0, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
    ],
  },
  {
    table: 'card',
    rows: [
      { name: '加速卡', type: 'speed', status: 1 },
      { name: '翻倍卡', type: 'double', status: 1 },
      { name: '保底卡', type: 'guarantee', status: 1 },
    ],
  },
  {
    table: 'member_card',
    rows: [
      { member_id: 1, card_id: 1, status: 0, used_at: null, expired_at: null, obtained_at: '2026-11-08 10:00:00' },
      { member_id: 2, card_id: 2, status: 0, used_at: null, expired_at: null, obtained_at: '2026-11-08 11:00:00' },
    ],
  },
  {
    table: 'red_packet',
    rows: [
      { code: 'RED2026A001', amount: 5000, total: 100, per_amount: 50, used: 0, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
      { code: 'RED2026B002', amount: 10000, total: 200, per_amount: 50, used: 0, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59' },
    ],
  },
  {
    table: 'upload_files',
    rows: [
      { name: 'demo1.jpg', path: '/uploads/demo1.jpg', size: 102400 },
      { name: 'demo2.png', path: '/uploads/demo2.png', size: 204800 },
      { name: 'demo3.webp', path: '/uploads/demo3.webp', size: 51200 },
    ],
  },
  {
    table: 'news_category',
    rows: [
      { name: '公司新闻', status: 1, sort: 1 },
      { name: '产品更新', status: 1, sort: 2 },
      { name: '活动公告', status: 1, sort: 3 },
    ],
  },
  {
    table: 'news',
    rows: [
      { title: 'V6MAX 3.0 版本发布', content: '全新 UI，全新体验', category_id: 2, status: 1 },
      { title: '海外站点上线', content: '支持多语言多币种', category_id: 1, status: 1 },
      { title: '双11活动预告', content: '全场盲盒8折', category_id: 3, status: 1 },
    ],
  },
  {
    table: 'short_link',
    rows: [
      { code: 'SL001', target_url: 'https://example.com/activity/001', click_count: 128 },
      { code: 'SL002', target_url: 'https://example.com/activity/002', click_count: 66 },
      { code: 'SL003', target_url: 'https://example.com/activity/003', click_count: 32 },
    ],
  },
  {
    table: 'coupon_shop',
    rows: [
      { name: '满100减10', amount: 1000, threshold: 10000, status: 1 },
      { name: '满500减50', amount: 5000, threshold: 50000, status: 1 },
      { name: '满1000减100', amount: 10000, threshold: 100000, status: 1 },
    ],
  },
  {
    table: 'coupon_integral',
    rows: [
      { name: '积分券500', points: 500, status: 1 },
      { name: '积分券1000', points: 1000, status: 1 },
      { name: '积分券2000', points: 2000, status: 1 },
    ],
  },
  {
    table: 'coupon',
    rows: [
      { name: '新用户券', type: 'newbie', amount: 500, status: 1 },
      { name: '复购券', type: 'repurchase', amount: 800, status: 1 },
      { name: 'VIP券', type: 'vip', amount: 1500, status: 1 },
    ],
  },
  // 依赖 coupon_template，需在 coupon_template 种子之后插入
  // 先插入 coupon_template，再插入 member_coupon
  {
    table: 'coupon_template',
    rows: [
      { name: '新用户券', type: 'amount', value: 500, min_amount: 0, scope: 'all', total: 1000, per_limit: 1, valid_days: 30, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59', status: 1 },
      { name: '复购券', type: 'amount', value: 800, min_amount: 0, scope: 'all', total: 500, per_limit: 1, valid_days: 30, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59', status: 1 },
      { name: 'VIP券', type: 'amount', value: 1500, min_amount: 0, scope: 'all', total: 200, per_limit: 1, valid_days: 30, start_at: '2026-11-01 00:00:00', end_at: '2026-12-31 23:59:59', status: 1 },
    ],
  },
  {
    table: 'member_coupon',
    rows: [
      { member_id: 1, template_id: 1, status: 0, used_at: null, expired_at: '2026-12-31 23:59:59', obtained_at: '2026-11-08 10:00:00' },
      { member_id: 2, template_id: 2, status: 1, used_at: '2026-11-08 12:00:00', expired_at: '2026-12-31 23:59:59', obtained_at: '2026-11-08 11:00:00' },
    ],
  },
  {
    table: 'rank_prize_log',
    rows: [
      { member_id: 1, prize_type: 'balance', prize_val: 10000, rank_date: '2026-11-07' },
      { member_id: 2, prize_type: 'balance', prize_val: 5000, rank_date: '2026-11-07' },
      { member_id: 3, prize_type: 'coupon', prize_val: 2000, rank_date: '2026-11-07' },
    ],
  },
  {
    table: 'rank_info',
    rows: [
      { user_id: 1, rank: 1, value: 150000, date: '2026-11-07' },
      { user_id: 2, rank: 2, value: 120000, date: '2026-11-07' },
      { user_id: 3, rank: 3, value: 90000, date: '2026-11-07' },
    ],
  },
  {
    table: 'welfare_room',
    rows: [
      { name: '福利房A', type: 1, password: '', max_members: 10, status: 1, created_by: 1 },
      { name: '福利房B', type: 1, password: '', max_members: 20, status: 1, created_by: 2 },
    ],
  },
  {
    table: 'welfare_room_goods',
    rows: [
      { room_id: 1, goods_id: 1, qty: 5 },
      { room_id: 1, goods_id: 2, qty: 3 },
      { room_id: 2, goods_id: 3, qty: 2 },
    ],
  },
  {
    table: 'risk_alert',
    rows: [
      { type: '高频开箱', level: 2, member_id: 1, content: '用户1小时内开箱50次', is_read: 0 },
      { type: '异常登录', level: 1, member_id: 2, content: '异地登录提醒', is_read: 1 },
      { type: '大额充值', level: 3, member_id: 3, content: '单笔充值超过1000美元', is_read: 0 },
    ],
  },
  {
    table: 'risk_settings',
    rows: [
      { key: 'alert_enabled', value: '1' },
      { key: 'high_freq_threshold', value: '30' },
      { key: 'large_amount_threshold', value: '100000' },
    ],
  },
  {
    table: 'security_protect_log',
    rows: [
      { user_id: 1, type: 'frequency', reason: '开箱频率过高' },
      { user_id: 2, type: 'amount', reason: '充值金额异常' },
    ],
  },
  {
    table: 'payment_risk_log',
    rows: [
      { order_no: 'RO20261108001', risk_type: 'velocity' },
      { order_no: 'RO20261108002', risk_type: 'amount' },
    ],
  },
  {
    table: 'payment_chargeback_log',
    rows: [
      { order_no: 'RO20261108003', reason: '用户发起拒付' },
    ],
  },
  {
    table: 'cooperation_apply',
    rows: [
      { applicant: '张三', type: 'agent', status: 0 },
      { applicant: '李四', type: 'partner', status: 1 },
      { applicant: '王五', type: 'agent', status: 2 },
    ],
  },
  {
    table: 'admin_log',
    rows: [
      { admin_id: 1, action: '登录后台', url: '/admin/login', ip: '127.0.0.1', created_at: '2026-11-08 10:00:00' },
      { admin_id: 1, action: '编辑配置', url: '/admin/config/website', ip: '127.0.0.1', created_at: '2026-11-08 11:00:00' },
    ],
  },
  {
    table: 'version_manager',
    rows: [
      { version: '1.0.0', changelog: '首次发布', force: 0, status: 1 },
      { version: '1.1.0', changelog: '新增海外站点配置', force: 0, status: 1 },
      { version: '1.2.0', changelog: '优化开奖算法', force: 1, status: 1 },
    ],
  },
  // 投诉与售后
  {
    table: 'complaint',
    rows: [
      { member_id: 1, order_no: 'ORD20261107001', type: 'goods', content: '商品与描述不符，颜色差异较大', images: '', status: 0, reply: '', created_at: '2026-11-07 10:30:00', updated_at: null },
      { member_id: 2, order_no: 'ORD20261107002', type: 'logistics', content: '订单已发货5天仍未收到', images: '', status: 1, reply: '已联系物流核实', created_at: '2026-11-07 09:15:00', updated_at: null },
      { member_id: 3, order_no: 'ORD20261107003', type: 'payment', content: '同一订单扣款两次', images: '', status: 2, reply: '已退款至原支付账户', created_at: '2026-11-06 16:45:00', updated_at: null },
    ],
  },
  {
    table: 'complaint_reason',
    rows: [
      { order_category: 1, reason_text: '没有开奖', reason_text_en: 'Draw did not happen', reason_text_es: 'El sorteo no se realizo', sort: 90, status: 1, created_at: '2026-11-07 11:37:01', updated_at: null },
      { order_category: 1, reason_text: '开奖结果异常', reason_text_en: 'Draw result is abnormal', reason_text_es: 'Resultado de sorteo anormal', sort: 80, status: 1, created_at: '2026-11-07 11:37:01', updated_at: null },
      { order_category: 1, reason_text: '支付成功但未扣盒', reason_text_en: 'Payment succeeded but box draw was not deducted', reason_text_es: 'El pago fue exitoso, pero no se desconto el sorteo', sort: 70, status: 1, created_at: '2026-11-07 11:37:01', updated_at: null },
      { order_category: 1, reason_text: '其他问题', reason_text_en: 'Other issue', reason_text_es: 'Otro problema', sort: 10, status: 1, created_at: '2026-11-07 11:37:01', updated_at: null },
    ],
  },
];

// === 执行 ===
let inserted = 0;
let skipped = 0;
let failed = 0;

const insertMany = db.transaction((table, rows) => {
  for (const row of rows) {
    const keys = Object.keys(row);
    const cols = keys.join(', ');
    const placeholders = keys.map(() => '?').join(', ');
    const params = keys.map(k => row[k] === undefined ? null : row[k]);
    try {
      db.prepare(`INSERT OR IGNORE INTO ${table} (${cols}) VALUES (${placeholders})`).run(...params);
      inserted++;
    } catch (e) {
      console.error(`  ✗ ${table}: ${e.message}`);
      failed++;
    }
  }
});

for (const seed of seeds) {
  const table = seed.table;
  // 检查表是否存在
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(table);
  if (!exists) {
    console.log(`⚠ 表 ${table} 不存在，跳过`);
    continue;
  }

  // 检查是否为空
  const count = db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;
  if (count > 0) {
    console.log(`⏭ ${table} 已有 ${count} 条数据，跳过`);
    skipped++;
    continue;
  }

  if (dryRun) {
    console.log(`[dry-run] ${table}: 将插入 ${seed.rows.length} 条`);
    continue;
  }

  insertMany(table, seed.rows);
  console.log(`✅ ${table}: 插入 ${seed.rows.length} 条`);
}

console.log(`\n========== 完成 ==========`);
console.log(`插入: ${inserted} | 跳过: ${skipped} | 失败: ${failed}`);

db.close();
process.exit(failed > 0 ? 1 : 0);
