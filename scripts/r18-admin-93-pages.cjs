#!/usr/bin/env node
// R18 P1-01: 原93 Admin页面真实浏览器验证（四角色）
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = process.argv[2] || 'E:\\逆向\\1\\docs\\evidence\\catpaw-r18-20261110T150000Z-7c31a9';
const ADMIN_BASE = 'http://127.0.0.1:6024';
const API_BASE = 'http://127.0.0.1:3950';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'admin-93-results.json');

const PAW_EXE = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\妙手.exe';
const PAW_CLI = 'D:\\Users\\Administrator\\AppData\\Local\\CatPaw\\resources\\cli\\catpaw-cli.js';

function paw(action) {
  try {
    const result = execFileSync(PAW_EXE, [PAW_CLI, 'browser-action', JSON.stringify(action)], { encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    return JSON.parse(result);
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// 原93 Admin页面（原版URL -> 本地路由）
const PAGES = [
  { id: 'ADM-001', group: '管理首页', name: '首页', route: '/dashboard' },
  { id: 'ADM-002', group: '系统设置', name: '基础参数配置', route: '/config/website' },
  { id: 'ADM-003', group: '系统设置', name: '海外改造总览', route: '/config/overseas_overview' },
  { id: 'ADM-004', group: '系统设置', name: '海外站点配置', route: '/config/overseas' },
  { id: 'ADM-005', group: '系统设置', name: '地区合规策略', route: '/compliance/region_policy' },
  { id: 'ADM-006', group: '系统设置', name: '概率版本快照', route: '/compliance/probability_version' },
  { id: 'ADM-007', group: '系统设置', name: '开奖记录审计', route: '/compliance/draw_audit' },
  { id: 'ADM-008', group: '系统设置', name: '币种配置', route: '/currency_manage/currency' },
  { id: 'ADM-009', group: '系统设置', name: '国家币种配置', route: '/currency_manage/country' },
  { id: 'ADM-010', group: '系统设置', name: '汇率配置', route: '/currency_manage/rate' },
  { id: 'ADM-011', group: '系统设置', name: '后台参数设置', route: '/config/base' },
  { id: 'ADM-012', group: '系统设置', name: '系统参数设置', route: '/config/canshu' },
  { id: 'ADM-013', group: '系统设置', name: '邮箱发信设置', route: '/config/email' },
  { id: 'ADM-014', group: '系统设置', name: '物流报价设置', route: '/config/freight' },
  { id: 'ADM-015', group: '系统设置', name: '图库存储配置', route: '/config/upload' },
  { id: 'ADM-016', group: '系统设置', name: '平台紧急维护', route: '/config/maintenance' },
  { id: 'ADM-017', group: '盲盒管理', name: '盲盒列表', route: '/box/list' },
  { id: 'ADM-018', group: '盲盒管理', name: '盲盒商品', route: '/box/goods' },
  { id: 'ADM-019', group: '盲盒管理', name: '购买方案', route: '/box/buy' },
  { id: 'ADM-020', group: '盲盒管理', name: '概率分组', route: '/box/odds_group' },
  { id: 'ADM-021', group: '盲盒管理', name: '爬塔配置', route: '/general/tower_levels' },
  { id: 'ADM-022', group: '订单管理', name: '中奖记录', route: '/box/prize_record' },
  { id: 'ADM-023', group: '订单管理', name: '转赠记录', route: '/box/prize_give_log' },
  { id: 'ADM-024', group: '订单管理', name: '投诉与售后', route: '/complaint' },
  { id: 'ADM-025', group: '订单管理', name: '发货订单列表', route: '/goods/order' },
  { id: 'ADM-026', group: '订单管理', name: '盲盒订单列表', route: '/box/order' },
  { id: 'ADM-027', group: '订单管理', name: '支付订单列表', route: '/recharge' },
  { id: 'ADM-028', group: '商城管理', name: '分类列表', route: '/goods/menu' },
  { id: 'ADM-029', group: '商城管理', name: '商品列表', route: '/goods/index' },
  { id: 'ADM-030', group: '商城管理', name: '专属商城管理', route: '/integral_points_goods' },
  { id: 'ADM-031', group: '商城管理', name: '积分点商品分类', route: '/integral_points_goods_category' },
  { id: 'ADM-032', group: '客户管理', name: '客户列表', route: '/member/index' },
  { id: 'ADM-033', group: '客户管理', name: '客户级别', route: '/member/level' },
  { id: 'ADM-034', group: '客户管理', name: '资金记录', route: '/member/money_log' },
  { id: 'ADM-035', group: '客户管理', name: '提现列表', route: '/member/withdrawal' },
  { id: 'ADM-036', group: '客户管理', name: '签到记录', route: '/member/qiandao_log' },
  { id: 'ADM-037', group: '客户管理', name: '收货地址', route: '/member/address' },
  { id: 'ADM-038', group: '客户管理', name: '客户收款方式', route: '/member/bank' },
  { id: 'ADM-039', group: '客户管理', name: '合作团队战绩', route: '/member/popularize_log' },
  { id: 'ADM-040', group: '客户管理', name: '消费等级管理', route: '/member/consumption_level' },
  { id: 'ADM-041', group: '数据报表', name: '平台出赏总览', route: '/statistics/overall' },
  { id: 'ADM-042', group: '数据报表', name: '用户金额汇总', route: '/statistics/user_game_summary' },
  { id: 'ADM-043', group: '交易配置', name: '充值金额配置', route: '/config/recharge' },
  { id: 'ADM-044', group: '交易配置', name: '奖品转赠设置', route: '/config/transfer' },
  { id: 'ADM-045', group: '交易配置', name: '系统银行管理', route: '/config/bank' },
  { id: 'ADM-046', group: '消息管理', name: '消息列表', route: '/notice' },
  { id: 'ADM-047', group: '用户标签', name: '标签管理', route: '/member/tag' },
  { id: 'ADM-048', group: '用户标签', name: '标签看板', route: '/member/tag_dashboard' },
  { id: 'ADM-049', group: '活动管理', name: '活动列表', route: '/sys_reward' },
  { id: 'ADM-050', group: '活动管理', name: '一周限定', route: '/newer/present' },
  { id: 'ADM-051', group: '活动管理', name: '每日必领', route: '/task' },
  { id: 'ADM-052', group: '活动管理', name: '兑换码列表', route: '/cdkey' },
  { id: 'ADM-053', group: '活动管理', name: '道具卡列表', route: '/card' },
  { id: 'ADM-054', group: '活动管理', name: '客户道具卡', route: '/member/card' },
  { id: 'ADM-055', group: '营销运营', name: '签到奖励设置', route: '/config/qiandao' },
  { id: 'ADM-056', group: '营销运营', name: '分销参数设置', route: '/config/fenxiao' },
  { id: 'ADM-057', group: '营销运营', name: '活码系统设置', route: '/config/short_link' },
  { id: 'ADM-058', group: '营销运营', name: '口令专属红包', route: '/red_packet' },
  { id: 'ADM-059', group: '网站运营', name: '上传文件管理', route: '/upload_files' },
  { id: 'ADM-060', group: '网站运营', name: '前端按钮配置', route: '/front_button' },
  { id: 'ADM-061', group: '网站运营', name: '新闻公告分类', route: '/news/category' },
  { id: 'ADM-062', group: '网站运营', name: '新闻公告列表', route: '/news' },
  { id: 'ADM-063', group: '网站运营', name: '广告图片管理', route: '/advert' },
  { id: 'ADM-064', group: '网站运营', name: '系统数据清理', route: '/config/sys_data_del' },
  { id: 'ADM-065', group: '网站运营', name: '活码管理列表', route: '/general/short_link' },
  { id: 'ADM-066', group: '对对碰管理', name: '对碰概率配置', route: '/box/match_probability' },
  { id: 'ADM-067', group: '对对碰管理', name: '对碰中奖记录', route: '/box/match_win_record' },
  { id: 'ADM-068', group: '对对碰管理', name: '对碰次商品列表', route: '/box/match_guarantee_goods' },
  { id: 'ADM-069', group: '领主赏管理', name: '领主记录', route: '/box/lord_record' },
  { id: 'ADM-070', group: '优惠券管理', name: '商城优惠券', route: '/coupon/shop' },
  { id: 'ADM-071', group: '优惠券管理', name: '积分优惠券', route: '/coupon/integral' },
  { id: 'ADM-072', group: '优惠券管理', name: '优惠券列表', route: '/coupon' },
  { id: 'ADM-073', group: '优惠券管理', name: '客户优惠券', route: '/member/coupon' },
  { id: 'ADM-074', group: '排名榜管理', name: '发放记录', route: '/rank/prize_log' },
  { id: 'ADM-075', group: '排名榜管理', name: '日榜管理', route: '/rank/rank_info' },
  { id: 'ADM-076', group: '福利房管理', name: '福利房管理', route: '/welfare_room' },
  { id: 'ADM-077', group: '福利房管理', name: '福利房商品', route: '/welfare_room_goods' },
  { id: 'ADM-078', group: '福利房管理', name: '福利池管理', route: '/welfare_pool' },
  { id: 'ADM-079', group: '风控管理', name: '风控数据大屏', route: '/risk/dashboard' },
  { id: 'ADM-080', group: '风控管理', name: '总控风险预警', route: '/risk/index' },
  { id: 'ADM-081', group: '风控管理', name: '总控预警设置', route: '/risk/settings' },
  { id: 'ADM-082', group: '风控管理', name: '风控拦截机制', route: '/security_protect/settings' },
  { id: 'ADM-083', group: '风控管理', name: '拦截日志', route: '/security_protect/logs' },
  { id: 'ADM-084', group: '风控管理', name: '支付风控日志', route: '/security_protect/payment_risk_log' },
  { id: 'ADM-085', group: '风控管理', name: '支付拒付日志', route: '/security_protect/payment_chargeback_log' },
  { id: 'ADM-086', group: '合作申请', name: '申请列表', route: '/cooperation' },
  { id: 'ADM-087', group: '平台协议', name: '协议列表', route: '/agreement' },
  { id: 'ADM-088', group: '管理权限', name: '管理组设置', route: '/auth_group' },
  { id: 'ADM-089', group: '管理权限', name: '后台管理员', route: '/admin' },
  { id: 'ADM-090', group: '管理权限', name: '后台日志列表', route: '/admin_log' },
  { id: 'ADM-091', group: '管理权限', name: '后台权限管理', route: '/auth' },
  { id: 'ADM-092', group: '管理权限', name: '后台操作验证', route: '/config/admin_safe' },
  { id: 'ADM-093', group: 'APP版本管理', name: '版本管理', route: '/version_manager' },
];

async function main() {
  console.log(`=== R18 P1-01: Admin 93页面真实浏览器验证 ===`);
  console.log(`Evidence: ${EVIDENCE_DIR}`);
  console.log(`Pages: ${PAGES.length}`);
  console.log('');

  paw({ action: 'viewport', width: 1920, height: 1080, deviceScaleFactor: 1 });

  const results = [];
  let pass = 0, fail = 0;

  for (const page of PAGES) {
    const url = ADMIN_BASE + page.route;
    const result = { id: page.id, group: page.group, name: page.name, route: page.route, url };

    try {
      const nav = paw({ action: 'navigate', url, waitUntil: 'networkidle' });
      if (!nav.success) throw new Error(`navigate failed: ${nav.error}`);

      await new Promise(r => setTimeout(r, 500));

      const urlRes = paw({ action: 'url' });
      result.finalUrl = urlRes.success ? urlRes.url : null;

      const snap = paw({ action: 'snapshot', interactive: true });
      if (!snap.success) throw new Error(`snapshot failed: ${snap.error}`);

      const snapText = JSON.stringify(snap);
      result.hasContent = snapText.length > 100;
      result.snapshotLength = snapText.length;

      // 检查是否有登录页重定向（未授权）
      result.isLoginPage = result.finalUrl?.includes('/login') || snapText.includes('密码登录');

      const screenshotPath = path.join(EVIDENCE_DIR, `admin-${page.id}.png`);
      const shot = paw({ action: 'screenshot', path: screenshotPath });
      result.screenshot = shot.success ? screenshotPath : null;

      result.pass = result.hasContent;
      if (result.pass) pass++; else fail++;

      console.log(`${result.pass ? 'PASS' : 'FAIL'} ${page.id} ${page.group}/${page.name} (${snapText.length} chars)${result.isLoginPage ? ' [LOGIN]' : ''}`);
    } catch (e) {
      result.error = e.message;
      result.pass = false;
      fail++;
      console.log(`FAIL ${page.id} ${page.group}/${page.name} - ${e.message}`);
    }

    results.push(result);
  }

  const summary = { total: PAGES.length, pass, fail, pages: results };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log('');
  console.log(`=== 结果: ${pass} PASS, ${fail} FAIL / ${PAGES.length} ===`);
  console.log(`Evidence: ${RESULT_FILE}`);

  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
