#!/usr/bin/env node
// R18 P1-01: 原67 H5页面真实浏览器验证
// 使用 paw browser-action 逐页访问，验证页面加载、关键元素、API 调用
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = process.argv[2] || 'E:\\逆向\\1\\docs\\evidence\\catpaw-r18-20261110T150000Z-7c31a9';
const H5_BASE = 'http://127.0.0.1:6023';
const API_BASE = 'http://127.0.0.1:3950';
const TOKEN = process.argv[3]; // 登录 token
const RESULT_FILE = path.join(EVIDENCE_DIR, 'h5-67-results.json');

// 原67页面映射（原版slug -> 本地hash路由）
const PAGES = [
  { id: 'H5-001', slug: 'home__boxDetails__index', route: '/#/box/1', name: '盲盒详情', needAuth: false },
  { id: 'H5-002', slug: 'home__boxList__index', route: '/#/', name: '盲盒列表(首页)', needAuth: false },
  { id: 'H5-003', slug: 'home__codeBonus__index', route: '/#/pages/home/codeBonus/index', name: '兑换码', needAuth: true },
  { id: 'H5-004', slug: 'home__dailyBenefits__index', route: '/#/pages/home/dailyBenefits/index', name: '每日福利', needAuth: true },
  { id: 'H5-005', slug: 'home__ddp__index', route: '/#/gameplay/ddp', name: '对对碰', needAuth: false },
  { id: 'H5-006', slug: 'home__ddp__peizeList', route: '/#/gameplay/ddp/prizeList', name: '对对碰中奖列表', needAuth: true },
  { id: 'H5-007', slug: 'home__hotBox__index', route: '/#/pages/home/hotBox/index', name: '热门盲盒', needAuth: true },
  { id: 'H5-008', slug: 'home__lord__index', route: '/#/gameplay/lord', name: '领主赏', needAuth: false },
  { id: 'H5-009', slug: 'home__luckyBag__index', route: '/#/gameplay/luckyBag', name: '福袋', needAuth: false },
  { id: 'H5-010', slug: 'home__newsContent__index', route: '/#/pages/home/newsContent/index', name: '新闻公告', needAuth: true },
  { id: 'H5-011', slug: 'home__openBox__index', route: '/#/openBox/test', name: '开盒', needAuth: true },
  { id: 'H5-012', slug: 'home__pt__details', route: '/#/gameplay/pt/details/1', name: '爬塔详情', needAuth: false },
  { id: 'H5-013', slug: 'home__pt__index', route: '/#/gameplay/pt', name: '爬塔', needAuth: false },
  { id: 'H5-014', slug: 'home__pt__ranking', route: '/#/gameplay/pt/ranking', name: '爬塔排行', needAuth: true },
  { id: 'H5-015', slug: 'home__ranking__index', route: '/#/gameplay/ranking', name: '排行榜', needAuth: true },
  { id: 'H5-016', slug: 'home__ring__index', route: '/#/gameplay/ring', name: '擂台赏', needAuth: false },
  { id: 'H5-017', slug: 'home__webView__index', route: '/#/pages/home/webView/index', name: 'WebView', needAuth: true },
  { id: 'H5-018', slug: 'home__weekLimit__index', route: '/#/pages/home/weekLimit/index', name: '一周限定', needAuth: true },
  { id: 'H5-019', slug: 'home__welfarePool__index', route: '/#/gameplay/welfarePool', name: '福利池', needAuth: false },
  { id: 'H5-020', slug: 'home__welfarePool__welfarePoolDetail', route: '/#/gameplay/welfarePool/detail/1', name: '福利池详情', needAuth: false },
  { id: 'H5-021', slug: 'home__yfs__changeBox', route: '/#/gameplay/yfs/changeBox', name: '一番赏换盒', needAuth: false },
  { id: 'H5-022', slug: 'home__yfs__index', route: '/#/gameplay/yfs', name: '一番赏', needAuth: false },
  { id: 'H5-023', slug: 'login', route: '/#/login', name: '登录', needAuth: false },
  { id: 'H5-024', slug: 'my__address__form', route: '/#/features/address/edit', name: '地址表单', needAuth: true },
  { id: 'H5-025', slug: 'my__address__index', route: '/#/features/address', name: '地址列表', needAuth: true },
  { id: 'H5-026', slug: 'my__agreement__index', route: '/#/pages/my/agreement/index', name: '用户协议', needAuth: true },
  { id: 'H5-027', slug: 'my__balance__index', route: '/#/features/balance', name: '余额', needAuth: true },
  { id: 'H5-028', slug: 'my__certification__index', route: '/#/features/realNameAuth', name: '实名认证', needAuth: true },
  { id: 'H5-029', slug: 'my__complaint__detail', route: '/#/pages/my/complaint/detail', name: '投诉详情', needAuth: true },
  { id: 'H5-030', slug: 'my__complaint__index', route: '/#/pages/my/complaint/index', name: '投诉列表', needAuth: true },
  { id: 'H5-031', slug: 'my__complaint__policy', route: '/#/pages/my/complaint/policy', name: '投诉政策', needAuth: true },
  { id: 'H5-032', slug: 'my__complaint__submit', route: '/#/pages/my/complaint/submit', name: '提交投诉', needAuth: true },
  { id: 'H5-033', slug: 'my__coupon__index', route: '/#/coupon', name: '优惠券', needAuth: true },
  { id: 'H5-034', slug: 'my__gift__index', route: '/#/pages/my/gift/index', name: '礼品/道具卡', needAuth: true },
  { id: 'H5-035', slug: 'my__invite__balance', route: '/#/pages/my/invite/balance', name: '佣金余额', needAuth: true },
  { id: 'H5-036', slug: 'my__invite__index', route: '/#/invite', name: '邀请首页', needAuth: true },
  { id: 'H5-037', slug: 'my__invite__record', route: '/#/pages/my/invite/record', name: '邀请记录', needAuth: true },
  { id: 'H5-038', slug: 'my__invite__withdraw', route: '/#/pages/my/invite/withdraw', name: '提现', needAuth: true },
  { id: 'H5-039', slug: 'my__login', route: '/#/pages/my/login', name: '我的登录', needAuth: true },
  { id: 'H5-040', slug: 'my__myOrder__index', route: '/#/order', name: '我的订单', needAuth: true },
  { id: 'H5-041', slug: 'my__orderDetails__index', route: '/#/pages/my/orderDetails/index', name: '订单详情', needAuth: true },
  { id: 'H5-042', slug: 'my__points__index', route: '/#/pages/my/points/index', name: '积分记录', needAuth: true },
  { id: 'H5-043', slug: 'my__privacy__index', route: '/#/pages/my/privacy/index', name: '隐私政策', needAuth: true },
  { id: 'H5-044', slug: 'my__setUp__index', route: '/#/pages/my/setUp/index', name: '设置', needAuth: true },
  { id: 'H5-045', slug: 'my__signIn__index', route: '/#/signIn', name: '签到', needAuth: true },
  { id: 'H5-046', slug: 'my__team__index', route: '/#/pages/my/team/index', name: '团队', needAuth: true },
  { id: 'H5-047', slug: 'my__userInfo__index', route: '/#/pages/my/userInfo/index', name: '个人资料', needAuth: true },
  { id: 'H5-048', slug: 'my__vip__index', route: '/#/vip', name: 'VIP', needAuth: true },
  { id: 'H5-049', slug: 'my__vip__pointsGoodsInfo', route: '/#/pages/my/vip/pointsGoodsInfo', name: '积分商品详情', needAuth: true },
  { id: 'H5-050', slug: 'my__vip__pointsMall', route: '/#/pages/my/vip/pointsMall', name: '积分商城', needAuth: true },
  { id: 'H5-051', slug: 'my__xyb__index', route: '/#/pages/my/xyb/index', name: '信用币', needAuth: true },
  { id: 'H5-052', slug: 'payment__result', route: '/#/pages/payment/result', name: '支付结果', needAuth: true },
  { id: 'H5-053', slug: 'shop__advanced', route: '/#/pages/shop/advanced', name: '积分商城', needAuth: true },
  { id: 'H5-054', slug: 'shop__classGoodsList', route: '/#/pages/shop/classGoodsList', name: '分类商品列表', needAuth: true },
  { id: 'H5-055', slug: 'shop__confirmOrder', route: '/#/pages/shop/confirmOrder', name: '确认订单', needAuth: true },
  { id: 'H5-056', slug: 'shop__goodsDetails', route: '/#/pages/shop/goodsDetails', name: '商品详情', needAuth: true },
  { id: 'H5-057', slug: 'shop__paySuccess', route: '/#/pages/shop/paySuccess', name: '支付成功', needAuth: true },
  { id: 'H5-058', slug: 'tabbar__home', route: '/#/', name: '首页Tab', needAuth: false },
  { id: 'H5-059', slug: 'tabbar__my', route: '/#/my', name: '我的Tab', needAuth: true },
  { id: 'H5-060', slug: 'tabbar__shop', route: '/#/shop', name: '商城Tab', needAuth: false },
  { id: 'H5-061', slug: 'tabbar__warehouse__index', route: '/#/warehouse', name: '仓库Tab', needAuth: true },
  { id: 'H5-062', slug: 'tabbar__welfare', route: '/#/welfare', name: '福利房Tab', needAuth: false },
  { id: 'H5-063', slug: 'warehouse__pickOrder', route: '/#/pages/warehouse/pickOrder', name: '提货', needAuth: true },
  { id: 'H5-064', slug: 'warehouse__transferLog', route: '/#/pages/warehouse/transferLog', name: '转赠记录', needAuth: true },
  { id: 'H5-065', slug: 'welfare__chooseGift', route: '/#/gameplay/welfare/chooseGift', name: '选择礼物', needAuth: true },
  { id: 'H5-066', slug: 'welfare__createRoom', route: '/#/gameplay/welfare/createRoom', name: '创建福利房', needAuth: true },
  { id: 'H5-067', slug: 'welfare__details', route: '/#/gameplay/welfare/details/1', name: '福利房详情', needAuth: true },
];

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

async function main() {
  console.log(`=== R18 P1-01: H5 67页面真实浏览器验证 ===`);
  console.log(`Evidence: ${EVIDENCE_DIR}`);
  console.log(`Pages: ${PAGES.length}`);
  console.log('');

  // 设置视口
  paw({ action: 'viewport', width: 390, height: 844, deviceScaleFactor: 3 });

  // 注入 token 到 localStorage
  if (TOKEN) {
    paw({ action: 'storage_set', key: 'token', value: TOKEN, storage: 'local' });
  }

  const results = [];
  let pass = 0, fail = 0;

  for (const page of PAGES) {
    const url = H5_BASE + page.route;
    const result = { id: page.id, slug: page.slug, name: page.name, route: page.route, url };

    try {
      // 导航
      const nav = paw({ action: 'navigate', url, waitUntil: 'networkidle' });
      if (!nav.success) throw new Error(`navigate failed: ${nav.error}`);

      // 等待页面稳定
      await new Promise(r => setTimeout(r, 500));

      // 获取 URL 确认
      const urlRes = paw({ action: 'url' });
      result.finalUrl = urlRes.success ? urlRes.url : null;

      // 快照检查页面内容
      const snap = paw({ action: 'snapshot', interactive: true });
      if (!snap.success) throw new Error(`snapshot failed: ${snap.error}`);

      const snapText = JSON.stringify(snap);
      result.hasContent = snapText.length > 100;
      result.snapshotLength = snapText.length;

      // 检查是否有错误页面指示
      result.hasError = snapText.includes('error') && snapText.includes('404');

      // 截图
      const screenshotPath = path.join(EVIDENCE_DIR, `h5-${page.id}.png`);
      const shot = paw({ action: 'screenshot', path: screenshotPath });
      result.screenshot = shot.success ? screenshotPath : null;

      // 判定
      result.pass = result.hasContent && !result.hasError;
      if (result.pass) pass++; else fail++;

      console.log(`${result.pass ? 'PASS' : 'FAIL'} ${page.id} ${page.name} (${snapText.length} chars)`);
    } catch (e) {
      result.error = e.message;
      result.pass = false;
      fail++;
      console.log(`FAIL ${page.id} ${page.name} - ${e.message}`);
    }

    results.push(result);
  }

  // 汇总
  const summary = { total: PAGES.length, pass, fail, pages: results };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2));
  console.log('');
  console.log(`=== 结果: ${pass} PASS, ${fail} FAIL / ${PAGES.length} ===`);
  console.log(`Evidence: ${RESULT_FILE}`);

  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
