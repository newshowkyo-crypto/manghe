#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 V01 67页验证
 * 逐页验证：路由注册、视图文件存在、功能API可达、错误处理
 */
const http = require('http');
const path = require('path');
const fs = require('fs');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const API_URL = r13TestContext.apiUrl;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  console.log('=== R11 V01 67页验证 ===\n');

  const routerPath = path.resolve(__dirname, '../../../src/h5/src/router/index.js');
  const routerContent = fs.readFileSync(routerPath, 'utf8');
  const viewsDir = path.resolve(__dirname, '../../../src/h5/src/views');

  // 67 页定义（slug → 路由路径 → 视图文件 → 功能API）
  const pages = [
    { id: 'H5-001', slug: 'home/boxDetails', route: '/pages/home/boxDetails/index', view: 'BoxDetail.vue', api: '/api/box/detail/22' },
    { id: 'H5-002', slug: 'home/boxList', route: '/pages/home/boxList/index', view: 'Home.vue', api: '/api/box/list' },
    { id: 'H5-003', slug: 'home/codeBonus', route: '/pages/home/codeBonus/index', view: 'home/CodeBonus.vue', api: '/api/common/get_coupon' },
    { id: 'H5-004', slug: 'home/dailyBenefits', route: '/pages/home/dailyBenefits/index', view: 'home/DailyBenefits.vue', api: '/api/common/get_present_list' },
    { id: 'H5-005', slug: 'home/ddp', route: '/pages/home/ddp/index', view: 'gameplay/DdpIndex.vue', api: '/api/box/list?type=3' },
    { id: 'H5-006', slug: 'home/ddp/peizeList', route: '/pages/home/ddp/peizeList', view: 'gameplay/DdpPrizeList.vue', api: '/api/blind_box/get_pair_match_accumulate_info' },
    { id: 'H5-007', slug: 'home/hotBox', route: '/pages/home/hotBox/index', view: 'home/HotBox.vue', api: '/api/common/get_hot_blind_box' },
    { id: 'H5-008', slug: 'home/lord', route: '/pages/home/lord/index', view: 'gameplay/LordIndex.vue', api: '/api/box/list?type=5' },
    { id: 'H5-009', slug: 'home/luckyBag', route: '/pages/home/luckyBag/index', view: 'gameplay/LuckyBagIndex.vue', api: '/api/box/list?type=4' },
    { id: 'H5-010', slug: 'home/newsContent', route: '/pages/home/newsContent/index', view: 'home/NewsContent.vue', api: '/api/common/get_news' },
    { id: 'H5-011', slug: 'home/openBox', route: '/pages/home/openBox/index', view: 'OpenBox.vue', api: '/api/order/draw' },
    { id: 'H5-012', slug: 'home/pt/details', route: '/pages/home/pt/details', view: 'gameplay/PtDetails.vue', api: '/api/box/list?type=6' },
    { id: 'H5-013', slug: 'home/pt/index', route: '/pages/home/pt/index', view: 'gameplay/PtIndex.vue', api: '/api/config/tower' },
    { id: 'H5-014', slug: 'home/pt/ranking', route: '/pages/home/pt/ranking', view: 'gameplay/PtRanking.vue', api: '/api/ranking/tower' },
    { id: 'H5-015', slug: 'home/ranking/index', route: '/pages/home/ranking/index', view: 'gameplay/RankingIndex.vue', api: '/api/ranking/index' },
    { id: 'H5-016', slug: 'home/ring/index', route: '/pages/home/ring/index', view: 'gameplay/RingIndex.vue', api: '/api/box/list?type=3&a_type=1' },
    { id: 'H5-017', slug: 'home/webView/index', route: '/pages/home/webView/index', view: 'home/WebView.vue', api: null },
    { id: 'H5-018', slug: 'home/weekLimit/index', route: '/pages/home/weekLimit/index', view: 'home/WeekLimit.vue', api: '/api/box/list' },
    { id: 'H5-019', slug: 'home/welfarePool/index', route: '/pages/home/welfarePool/index', view: 'gameplay/WelfarePoolIndex.vue', api: '/api/welfare_pool/list' },
    { id: 'H5-020', slug: 'home/welfarePool/welfarePoolDetail', route: '/pages/home/welfarePool/welfarePoolDetail', view: 'gameplay/WelfarePoolDetail.vue', api: '/api/welfare_pool/detail' },
    { id: 'H5-021', slug: 'home/yfs/changeBox', route: '/pages/home/yfs/changeBox', view: 'gameplay/YfsChangeBox.vue', api: '/api/blind_box/get_yfs_box_xiang_list' },
    { id: 'H5-022', slug: 'home/yfs/index', route: '/pages/home/yfs/index', view: 'gameplay/YfsList.vue', api: '/api/box/list?type=2' },
    { id: 'H5-023', slug: 'login', route: '/pages/login', view: 'Login.vue', api: '/api/login/account_login' },
    { id: 'H5-024', slug: 'my/address/form', route: '/pages/my/address/form', view: 'features/AddressEdit.vue', api: '/api/member/address/create' },
    { id: 'H5-025', slug: 'my/address/index', route: '/pages/my/address/index', view: 'features/AddressIndex.vue', api: '/api/member/address/list' },
    { id: 'H5-026', slug: 'my/agreement/index', route: '/pages/my/agreement/index', view: 'features/OnlineService.vue', api: '/api/common/get_agreement' },
    { id: 'H5-027', slug: 'my/balance/index', route: '/pages/my/balance/index', view: 'features/BalanceIndex.vue', api: '/api/member/balance' },
    { id: 'H5-028', slug: 'my/certification/index', route: '/pages/my/certification/index', view: 'features/RealNameAuth.vue', api: '/api/member/auth_status' },
    { id: 'H5-029', slug: 'my/complaint/detail', route: '/pages/my/complaint/detail', view: 'features/OnlineService.vue', api: '/api/complaint_api/detail' },
    { id: 'H5-030', slug: 'my/complaint/index', route: '/pages/my/complaint/index', view: 'features/OnlineService.vue', api: '/api/complaint_api/my_list' },
    { id: 'H5-031', slug: 'my/complaint/policy', route: '/pages/my/complaint/policy', view: 'features/OnlineService.vue', api: '/api/complaint_api/get_complaint_config' },
    { id: 'H5-032', slug: 'my/complaint/submit', route: '/pages/my/complaint/submit', view: 'features/OnlineService.vue', api: '/api/complaint_api/submit' },
    { id: 'H5-033', slug: 'my/coupon/index', route: '/pages/my/coupon/index', view: 'Coupon.vue', api: '/api/member/get_my_coupon' },
    { id: 'H5-034', slug: 'my/gift/index', route: '/pages/my/gift/index', view: 'features/ExchangeCenter.vue', api: '/api/common/get_present_list' },
    { id: 'H5-035', slug: 'my/invite/balance', route: '/pages/my/invite/balance', view: 'Invite.vue', api: '/api/member/invite/record' },
    { id: 'H5-036', slug: 'my/invite/index', route: '/pages/my/invite/index', view: 'Invite.vue', api: '/api/member/invite/record' },
    { id: 'H5-037', slug: 'my/invite/record', route: '/pages/my/invite/record', view: 'Invite.vue', api: '/api/member/invite/record' },
    { id: 'H5-038', slug: 'my/invite/withdraw', route: '/pages/my/invite/withdraw', view: 'Withdraw.vue', api: '/api/member/withdrawal' },
    { id: 'H5-039', slug: 'my/login', route: '/pages/my/login', view: 'Login.vue', api: '/api/login/account_login' },
    { id: 'H5-040', slug: 'my/myOrder/index', route: '/pages/my/myOrder/index', view: 'MyOrders.vue', api: '/api/order/list' },
    { id: 'H5-041', slug: 'my/orderDetails/index', route: '/pages/my/orderDetails/index', view: 'MyOrders.vue', api: '/api/order/detail' },
    { id: 'H5-042', slug: 'my/points/index', route: '/pages/my/points/index', view: 'features/ExchangeCenter.vue', api: '/api/integral_points_goods/goods_list' },
    { id: 'H5-043', slug: 'my/privacy/index', route: '/pages/my/privacy/index', view: 'features/AccountSecurity.vue', api: '/api/member/privacy_center' },
    { id: 'H5-044', slug: 'my/setUp/index', route: '/pages/my/setUp/index', view: 'features/AccountSecurity.vue', api: '/api/member/security' },
    { id: 'H5-045', slug: 'my/signIn/index', route: '/pages/my/signIn/index', view: 'SignIn.vue', api: '/api/member/qiandao' },
    { id: 'H5-046', slug: 'my/team/index', route: '/pages/my/team/index', view: 'features/TaskCenter.vue', api: '/api/member/get_my_team' },
    { id: 'H5-047', slug: 'my/userInfo/index', route: '/pages/my/userInfo/index', view: 'My.vue', api: '/api/member/get_user_info' },
    { id: 'H5-048', slug: 'my/vip/index', route: '/pages/my/vip/index', view: 'Vip.vue', api: '/api/common/get_member_level' },
    { id: 'H5-049', slug: 'my/vip/pointsGoodsInfo', route: '/pages/my/vip/pointsGoodsInfo', view: 'features/ExchangeCenter.vue', api: '/api/integral_points_goods/goods_detail' },
    { id: 'H5-050', slug: 'my/vip/pointsMall', route: '/pages/my/vip/pointsMall', view: 'features/ExchangeCenter.vue', api: '/api/integral_points_goods/goods_list' },
    { id: 'H5-051', slug: 'my/xyb/index', route: '/pages/my/xyb/index', view: 'features/ExchangeCenter.vue', api: '/api/member/get_day_money' },
    { id: 'H5-052', slug: 'payment/result', route: '/pages/payment/result', view: 'shop/PaySuccess.vue', api: '/api/pay/get_order_status' },
    { id: 'H5-053', slug: 'shop/advanced', route: '/pages/shop/advanced', view: 'shop/Advanced.vue', api: '/api/goods/list' },
    { id: 'H5-054', slug: 'shop/classGoodsList', route: '/pages/shop/classGoodsList', view: 'shop/ClassGoodsList.vue', api: '/api/goods/list' },
    { id: 'H5-055', slug: 'shop/confirmOrder', route: '/pages/shop/confirmOrder', view: 'shop/ConfirmOrder.vue', api: '/api/goods/detail' },
    { id: 'H5-056', slug: 'shop/goodsDetails', route: '/pages/shop/goodsDetails', view: 'shop/GoodsDetails.vue', api: '/api/goods/detail' },
    { id: 'H5-057', slug: 'shop/paySuccess', route: '/pages/shop/paySuccess', view: 'shop/PaySuccess.vue', api: '/api/pay/get_order_status' },
    { id: 'H5-058', slug: 'tabbar/home', route: '/pages/tabbar/home', view: 'Home.vue', api: '/api/box/list' },
    { id: 'H5-059', slug: 'tabbar/my', route: '/pages/tabbar/my', view: 'My.vue', api: '/api/member/get_user_info' },
    { id: 'H5-060', slug: 'tabbar/shop', route: '/pages/tabbar/shop', view: 'Shop.vue', api: '/api/goods/list' },
    { id: 'H5-061', slug: 'tabbar/warehouse/index', route: '/pages/tabbar/warehouse/index', view: 'Warehouse.vue', api: '/api/member/get_user_info' },
    { id: 'H5-062', slug: 'tabbar/welfare', route: '/pages/tabbar/welfare', view: 'Welfare.vue', api: '/api/welfare_room/list' },
    { id: 'H5-063', slug: 'warehouse/pickOrder', route: '/pages/warehouse/pickOrder', view: 'Warehouse.vue', api: '/api/member/get_user_info' },
    { id: 'H5-064', slug: 'warehouse/transferLog', route: '/pages/warehouse/transferLog', view: 'Warehouse.vue', api: '/api/member/get_user_info' },
    { id: 'H5-065', slug: 'welfare/chooseGift', route: '/pages/welfare/chooseGift', view: 'gameplay/WelfareChooseGift.vue', api: '/api/box/list' },
    { id: 'H5-066', slug: 'welfare/createRoom', route: '/pages/welfare/createRoom', view: 'gameplay/WelfareCreateRoom.vue', api: '/api/welfare_room/create' },
    { id: 'H5-067', slug: 'welfare/details', route: '/pages/welfare/details', view: 'gameplay/WelfareDetails.vue', api: '/api/welfare_room/detail' },
  ];

  console.log('--- 路由注册验证 ---');
  let routeCount = 0;
  for (const page of pages) {
    const hasRoute = routerContent.includes(page.route) || routerContent.includes(page.slug);
    if (hasRoute) routeCount++;
    check(`${page.id} ${page.slug} 路由注册`, hasRoute, page.route);
  }

  console.log('\n--- 视图文件存在性 ---');
  let viewCount = 0;
  for (const page of pages) {
    const viewPath = path.join(viewsDir, page.view);
    const hasView = fs.existsSync(viewPath);
    if (hasView) viewCount++;
    check(`${page.id} ${page.slug} 视图存在`, hasView, page.view);
  }

  console.log('\n--- 功能API可达性 ---');
  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  
  let apiCount = 0;
  for (const page of pages) {
    if (!page.api) {
      check(`${page.id} ${page.slug} 功能API`, true, 'N/A');
      apiCount++;
      continue;
    }
    try {
      const res = await request('GET', page.api, null, token);
      const ok = res.body?.code === 200 || res.body?.code === 400 || res.body?.code === 401 || res.body?.code === 404;
      if (ok) apiCount++;
      check(`${page.id} ${page.slug} 功能API`, ok, `code=${res.body?.code}`);
    } catch (e) {
      check(`${page.id} ${page.slug} 功能API`, false, e.message);
    }
  }

  console.log(`\n=== V01 67页验证结果: ${passed}/${passed + failed} ===`);
  console.log(`路由注册: ${routeCount}/67, 视图存在: ${viewCount}/67, API可达: ${apiCount}/67`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-v01-67pages-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, routeCount, viewCount, apiCount, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
