import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const original = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../docs/admin-menu-original.json'), 'utf8'));
const pagesContent = fs.readFileSync(path.resolve(__dirname, '../../admin/src/registry/pages.js'), 'utf8');

// 提取当前注册表中的路径
const currentPaths = [];
for (const m of pagesContent.matchAll(/path:\s*'([^']+)'/g)) {
  currentPaths.push(m[1]);
}

// 原版路径 -> 当前路径映射
const mapping = {
  '/admin/index/home': '/dashboard',
  '/admin/general/website': '/config/website',
  '/admin/general/overseas_overview': null,  // 缺失
  '/admin/general/overseas': '/config/overseas',
  '/admin/compliance/region_policy': '/compliance/region_policy',
  '/admin/compliance/probability_version': '/compliance/probability_version',
  '/admin/compliance/draw_audit': '/compliance/draw_audit',
  '/admin/currency_manage/currency': '/currency_manage/currency',
  '/admin/currency_manage/country': '/currency_manage/country',
  '/admin/currency_manage/rate': '/currency_manage/rate',
  '/admin/general/base': '/config/base',
  '/admin/general/canshu': '/config/canshu',
  '/admin/general/email_set': '/config/email',
  '/admin/general/freight_set': '/config/freight',
  '/admin/general/upload': '/config/upload',
  '/admin/general/weihu': '/config/maintenance',
  '/admin/blind_box/index': '/box/list',
  '/admin/blind_box.goods/index': '/box/goods',
  '/admin/blind_box.buy/index': '/box/buy',
  '/admin/blind_box.odds_group/index': '/box/odds_group',
  '/admin/general.tower_levels/index': '/general/tower_levels',
  '/admin/blind_box.prize_record/index': '/box/prize_record',
  '/admin/blind_box.prize_give_log/index': '/box/prize_give_log',
  '/admin/ComplaintManage/index': null,  // 缺失
  '/admin/goods.order/index': '/goods/order',
  '/admin/blind_box.order/index': '/box/order',
  '/admin/recharge/index': '/recharge',
  '/admin/goods.menu/index': '/goods/menu',
  '/admin/goods/index': '/goods/index',
  '/admin/integral_points_goods/index': '/integral_points_goods',
  '/admin/integral_points_goods_category/index': '/integral_points_goods_category',
  '/admin/member/index': '/member/index',
  '/admin/member.level/index': '/member/level',
  '/admin/member.money_log/index': '/member/money_log',
  '/admin/member.withdrawal/index': '/member/withdrawal',
  '/admin/member.qiandao_log/index': '/member/qiandao_log',
  '/admin/member.address/index': '/member/address',
  '/admin/member.bank/index': '/member/bank',
  '/admin/member.popularize_log/index': '/member/popularize_log',
  '/admin/member.consumption_level/index': '/member/consumption_level',
  '/admin/statistics/overall_statistics': '/statistics/overall',
  '/admin/statistics/user_game_summary': '/statistics/user_game_summary',
  '/admin/general/recharge_set': '/config/recharge',
  '/admin/general/transfer_set': '/config/transfer',
  '/admin/general.bank/index': '/config/bank',
  '/admin/notice/index': '/notice',
  '/admin/MemberTag/index': '/member/tag',
  '/admin/MemberTag/dashboard': '/member/tag_dashboard',
  '/admin/sys_reward/index': '/sys_reward',
  '/admin/newer/present': '/newer/present',
  '/admin/task/index': '/task',
  '/admin/cdkey/index': '/cdkey',
  '/admin/card/index': '/card',
  '/admin/member.card/index': '/member/card',
  '/admin/general.qiandao_set/index': '/config/qiandao',
  '/admin/general/fenxiao_set': '/config/fenxiao',
  '/admin/general/short_link_set': '/config/short_link',
  '/admin/red_packet/index': '/red_packet',
  '/admin/upload_files/index': '/upload_files',
  '/admin/front_button/index': '/front_button',
  '/admin/news.category/index': '/news/category',
  '/admin/news/index': '/news',
  '/admin/advert/index': '/advert',
  '/admin/general.sys_data_del/index': '/config/sys_data_del',
  '/admin/general.short_link/index': '/general/short_link',
  '/admin/blind_box_match_probability/index': '/box/match_probability',
  '/admin/blind_box_match_win_record/index': '/box/match_win_record',
  '/admin/blind_box_match_guarantee_goods/index': '/box/match_guarantee_goods',
  '/admin/blind_box.lord_record/index': '/box/lord_record',
  '/admin/Coupon/shop_index': '/coupon/shop',
  '/admin/integral_points_coupon/index': '/coupon/integral',
  '/admin/coupon/index': '/coupon',
  '/admin/member.coupon/index': '/member/coupon',
  '/admin/rank/prize_log': '/rank/prize_log',
  '/admin/rank/rank_info_index': '/rank/rank_info',
  '/admin/welfare_room/index': '/welfare_room',
  '/admin/welfare_room_goods/index': '/welfare_room_goods',
  '/admin/welfare_pool/index': '/welfare_pool',
  '/admin/RiskAlert/dashboard': '/risk/dashboard',
  '/admin/RiskAlert/index': '/risk/index',
  '/admin/RiskAlert/settings': '/risk/settings',
  '/admin/security_protect/settings': '/security_protect/settings',
  '/admin/security_protect/logs': '/security_protect/logs',
  '/admin/security_protect/payment_risk_log': '/security_protect/payment_risk_log',
  '/admin/security_protect/payment_chargeback_log': '/security_protect/payment_chargeback_log',
  '/admin/cooperation/index': '/cooperation',
  '/admin/agreement/index': '/agreement',
  '/admin/AuthGroup/index': '/auth_group',
  '/admin/admin/index': '/admin',
  '/admin/AdminLog/index': '/admin_log',
  '/admin/auth/index': '/auth',
  '/admin/general/admin_safe_set': '/config/admin_safe',
  '/admin/version_manager/index': '/version_manager',
};

const missing = [];
const matched = [];
for (const page of original) {
  const current = mapping[page.url];
  if (current === null || current === undefined) {
    missing.push(page);
  } else if (currentPaths.includes(current)) {
    matched.push({ original: page, current });
  } else {
    missing.push(page);
  }
}

console.log(`原版页面: ${original.length}`);
console.log(`当前注册: ${currentPaths.length}`);
console.log(`已映射: ${matched.length}`);
console.log(`缺失: ${missing.length}`);
console.log('\n=== 缺失页面 ===');
for (const m of missing) {
  console.log(`  ${m.name} -> ${m.url}`);
}
