/**
 * 原版67页面 vs 当前53视图 映射分析
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 原版67页面 (从 probe/out/h5 目录提取)
const originalPages = [
  'home__boxDetails__index',
  'home__boxList__index',
  'home__codeBonus__index',
  'home__dailyBenefits__index',
  'home__ddp__index',
  'home__ddp__peizeList',
  'home__hotBox__index',
  'home__lord__index',
  'home__luckyBag__index',
  'home__newsContent__index',
  'home__openBox__index',
  'home__pt__details',
  'home__pt__index',
  'home__pt__ranking',
  'home__ranking__index',
  'home__ring__index',
  'home__webView__index',
  'home__weekLimit__index',
  'home__welfarePool__index',
  'home__welfarePool__welfarePoolDetail',
  'home__yfs__changeBox',
  'home__yfs__index',
  'login',
  'my__address__form',
  'my__address__index',
  'my__agreement__index',
  'my__balance__index',
  'my__certification__index',
  'my__complaint__detail',
  'my__complaint__index',
  'my__complaint__policy',
  'my__complaint__submit',
  'my__coupon__index',
  'my__gift__index',
  'my__invite__balance',
  'my__invite__index',
  'my__invite__record',
  'my__invite__withdraw',
  'my__login',
  'my__myOrder__index',
  'my__orderDetails__index',
  'my__points__index',
  'my__privacy__index',
  'my__setUp__index',
  'my__signIn__index',
  'my__team__index',
  'my__userInfo__index',
  'my__vip__index',
  'my__vip__pointsGoodsInfo',
  'my__vip__pointsMall',
  'my__xyb__index',
  'payment__result',
  'shop__advanced',
  'shop__classGoodsList',
  'shop__confirmOrder',
  'shop__goodsDetails',
  'shop__paySuccess',
  'tabbar__home',
  'tabbar__my',
  'tabbar__shop',
  'tabbar__warehouse__index',
  'tabbar__welfare',
  'warehouse__pickOrder',
  'warehouse__transferLog',
  'welfare__chooseGift',
  'welfare__createRoom',
  'welfare__details',
];

// 当前53视图
const currentViews = [
  'Address.vue',
  'Balance.vue',
  'BoxDetail.vue',
  'Coupon.vue',
  'features/AccountSecurity.vue',
  'features/AddressEdit.vue',
  'features/AddressIndex.vue',
  'features/BalanceIndex.vue',
  'features/ExchangeCenter.vue',
  'features/MessageIndex.vue',
  'features/OnlineService.vue',
  'features/RealNameAuth.vue',
  'features/ReceiptIndex.vue',
  'features/RechargeDetail.vue',
  'features/RechargeIndex.vue',
  'features/TaskCenter.vue',
  'features/WithdrawalIndex.vue',
  'gameplay/DdpIndex.vue',
  'gameplay/DdpPrizeList.vue',
  'gameplay/LordIndex.vue',
  'gameplay/LuckyBagIndex.vue',
  'gameplay/PtDetails.vue',
  'gameplay/PtIndex.vue',
  'gameplay/PtRanking.vue',
  'gameplay/RankingIndex.vue',
  'gameplay/RingIndex.vue',
  'gameplay/WelfareChooseGift.vue',
  'gameplay/WelfareCreateRoom.vue',
  'gameplay/WelfareDetails.vue',
  'gameplay/WelfarePoolDetail.vue',
  'gameplay/WelfarePoolIndex.vue',
  'gameplay/YfsChangeBox.vue',
  'gameplay/YfsList.vue',
  'Home.vue',
  'info/About.vue',
  'info/FaqIndex.vue',
  'info/Feedback.vue',
  'info/PromotionDetail.vue',
  'info/PromotionIndex.vue',
  'info/ProtocolDetail.vue',
  'info/ProtocolList.vue',
  'info/RulesIndex.vue',
  'Invite.vue',
  'Login.vue',
  'My.vue',
  'MyOrders.vue',
  'OpenBox.vue',
  'Shop.vue',
  'SignIn.vue',
  'Vip.vue',
  'Warehouse.vue',
  'Welfare.vue',
  'Withdraw.vue',
];

// 映射表: 原版页面 -> 当前视图 (或 null 表示缺失)
const mapping = {
  'home__boxDetails__index': 'BoxDetail.vue',
  'home__boxList__index': 'Home.vue',
  'home__codeBonus__index': null,           // 缺失
  'home__dailyBenefits__index': null,       // 缺失
  'home__ddp__index': 'gameplay/DdpIndex.vue',
  'home__ddp__peizeList': 'gameplay/DdpPrizeList.vue',
  'home__hotBox__index': null,              // 缺失
  'home__lord__index': 'gameplay/LordIndex.vue',
  'home__luckyBag__index': 'gameplay/LuckyBagIndex.vue',
  'home__newsContent__index': null,         // 缺失
  'home__openBox__index': 'OpenBox.vue',
  'home__pt__details': 'gameplay/PtDetails.vue',
  'home__pt__index': 'gameplay/PtIndex.vue',
  'home__pt__ranking': 'gameplay/PtRanking.vue',
  'home__ranking__index': 'gameplay/RankingIndex.vue',
  'home__ring__index': 'gameplay/RingIndex.vue',
  'home__webView__index': null,             // 缺失
  'home__weekLimit__index': null,           // 缺失
  'home__welfarePool__index': 'gameplay/WelfarePoolIndex.vue',
  'home__welfarePool__welfarePoolDetail': 'gameplay/WelfarePoolDetail.vue',
  'home__yfs__changeBox': 'gameplay/YfsChangeBox.vue',
  'home__yfs__index': 'gameplay/YfsList.vue',
  'login': 'Login.vue',
  'my__address__form': 'features/AddressEdit.vue',
  'my__address__index': 'features/AddressIndex.vue',
  'my__agreement__index': null,             // 缺失
  'my__balance__index': 'features/BalanceIndex.vue',
  'my__certification__index': 'features/RealNameAuth.vue',
  'my__complaint__detail': null,            // 缺失
  'my__complaint__index': null,             // 缺失
  'my__complaint__policy': null,            // 缺失
  'my__complaint__submit': null,            // 缺失
  'my__coupon__index': 'Coupon.vue',
  'my__gift__index': null,                  // 缺失
  'my__invite__balance': null,              // 缺失
  'my__invite__index': 'Invite.vue',
  'my__invite__record': null,               // 缺失
  'my__invite__withdraw': null,             // 缺失
  'my__login': null,                        // 缺失 (与login重复)
  'my__myOrder__index': 'MyOrders.vue',
  'my__orderDetails__index': null,          // 缺失
  'my__points__index': null,                // 缺失
  'my__privacy__index': null,               // 缺失
  'my__setUp__index': null,                 // 缺失
  'my__signIn__index': 'SignIn.vue',
  'my__team__index': null,                  // 缺失
  'my__userInfo__index': null,              // 缺失
  'my__vip__index': 'Vip.vue',
  'my__vip__pointsGoodsInfo': null,         // 缺失
  'my__vip__pointsMall': null,              // 缺失
  'my__xyb__index': null,                   // 缺失
  'payment__result': null,                  // 缺失
  'shop__advanced': null,                   // 缺失
  'shop__classGoodsList': null,             // 缺失
  'shop__confirmOrder': null,               // 缺失
  'shop__goodsDetails': null,               // 缺失
  'shop__paySuccess': null,                 // 缺失
  'tabbar__home': 'Home.vue',
  'tabbar__my': 'My.vue',
  'tabbar__shop': 'Shop.vue',
  'tabbar__warehouse__index': 'Warehouse.vue',
  'tabbar__welfare': 'Welfare.vue',
  'warehouse__pickOrder': null,             // 缺失
  'warehouse__transferLog': null,           // 缺失
  'welfare__chooseGift': 'gameplay/WelfareChooseGift.vue',
  'welfare__createRoom': 'gameplay/WelfareCreateRoom.vue',
  'welfare__details': 'gameplay/WelfareDetails.vue',
};

// 分析
const matched = [];
const missing = [];
for (const [orig, curr] of Object.entries(mapping)) {
  if (curr) matched.push({ orig, curr });
  else missing.push(orig);
}

console.log(`原版页面: ${originalPages.length}`);
console.log(`当前视图: ${currentViews.length}`);
console.log(`已映射: ${matched.length}`);
console.log(`缺失: ${missing.length}`);
console.log('\n=== 缺失页面 ===');
for (const m of missing) {
  console.log(`  ${m}`);
}

// 输出映射 JSON
const outPath = path.resolve(__dirname, '../../docs/page-mapping.json');
fs.writeFileSync(outPath, JSON.stringify({ matched, missing, mapping }, null, 2));
console.log(`\n映射保存到: ${outPath}`);
