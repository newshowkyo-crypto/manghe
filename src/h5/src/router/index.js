import { createRouter, createWebHashHistory } from 'vue-router'
import { legacyDetail, legacyOpenBox, legacyAddress } from './legacy'

const routes = [
  {
    path: '/',
    component: () => import('../layouts/TabBar.vue'),
    children: [
      { path: '', name: 'home', component: () => import('../views/Home.vue'), meta: { tabbar: true } },
      { path: 'shop', name: 'shop', component: () => import('../views/Shop.vue'), meta: { tabbar: true } },
      { path: 'welfare', name: 'welfare', component: () => import('../views/Welfare.vue'), meta: { tabbar: true } },
      { path: 'warehouse', name: 'warehouse', component: () => import('../views/Warehouse.vue'), meta: { tabbar: true } },
      { path: 'my', name: 'my', component: () => import('../views/My.vue'), meta: { tabbar: true } }
    ]
  },
  { path: '/login', name: 'login', component: () => import('../views/Login.vue') },
  { path: '/box/:id', name: 'boxDetail', component: () => import('../views/BoxDetail.vue') },
  { path: '/openBox/:orderNo', name: 'openBox', component: () => import('../views/OpenBox.vue') },
  { path: '/balance', name: 'balance', component: () => import('../views/Balance.vue') },
  { path: '/invite', name: 'invite', component: () => import('../views/Invite.vue') },
  { path: '/invite/withdraw', name: 'withdraw', component: () => import('../views/Withdraw.vue') },
  { path: '/order', name: 'myOrders', component: () => import('../views/MyOrders.vue') },
  { path: '/address', name: 'address', component: () => import('../views/Address.vue') },
  { path: '/signIn', name: 'signIn', component: () => import('../views/SignIn.vue') },
  { path: '/coupon', name: 'coupon', component: () => import('../views/Coupon.vue') },
  { path: '/vip', name: 'vip', component: () => import('../views/Vip.vue') },

  // ==================== Fair 公示与验证（J07） ====================
  { path: '/campaign/signin', name: 'campaignSignin', component: () => import('../views/campaign/SigninLadder.vue') },
  { path: '/campaign/box_rain', name: 'campaignBoxRain', component: () => import('../views/campaign/BoxRain.vue') },
  { path: '/campaign/leaderboard', name: 'campaignLeaderboard', component: () => import('../views/campaign/Leaderboard.vue') },
  { path: '/cashout', name: 'cashout', component: () => import('../views/my/Cashout.vue') },
  { path: '/cashout/log', name: 'cashoutLog', component: () => import('../views/my/CashoutLog.vue') },
  { path: '/br', name: 'brLobby', component: () => import('../views/battle-royale/BrLobby.vue') },
  { path: '/br/tournament', name: 'brTournament', component: () => import('../views/battle-royale/BrTournament.vue') },
  { path: '/br/:roomId', name: 'brRoom', component: () => import('../views/battle-royale/BrRoom.vue') },
  { path: '/upgrade', name: 'upgradeIndex', component: () => import('../views/gameplay/UpgradeIndex.vue') },
  { path: '/battle', name: 'battleIndex', component: () => import('../views/gameplay/BattleIndex.vue') },
  { path: '/battle/pvp', name: 'pvpRoom', component: () => import('../views/gameplay/PvpRoom.vue') },
  { path: '/battle/:roomId', name: 'battleRoom', component: () => import('../views/gameplay/BattleRoom.vue') },
  { path: '/pay/mx', name: 'payMx', component: () => import('../views/pay/PayMx.vue') },
  { path: '/fair/open/:boxId', name: 'fairOpen', component: () => import('../views/fair/FairOpen.vue') },
  { path: '/fair/box/:id', name: 'fairBoxOdds', component: () => import('../views/fair/BoxOdds.vue') },
  { path: '/fair/verify', name: 'fairVerify', component: () => import('../views/fair/Verify.vue') },
  { path: '/maintenance-br', name: 'maintenanceBr', component: () => import('../views/fair/MaintenanceBr.vue') },

  // ==================== 玩法页 ====================
  { path: '/gameplay/yfs', name: 'yfsList', component: () => import('../views/gameplay/YfsList.vue') },
  { path: '/gameplay/yfs/changeBox', name: 'yfsChangeBox', component: () => import('../views/gameplay/YfsChangeBox.vue') },
  { path: '/gameplay/ddp', name: 'ddpIndex', component: () => import('../views/gameplay/DdpIndex.vue') },
  { path: '/gameplay/ddp/prizeList', name: 'ddpPrizeList', component: () => import('../views/gameplay/DdpPrizeList.vue') },
  { path: '/gameplay/lord', name: 'lordIndex', component: () => import('../views/gameplay/LordIndex.vue') },
  { path: '/gameplay/luckyBag', name: 'luckyBagIndex', component: () => import('../views/gameplay/LuckyBagIndex.vue') },
  { path: '/gameplay/ring', name: 'ringIndex', component: () => import('../views/gameplay/RingIndex.vue') },
  { path: '/gameplay/pt', name: 'ptIndex', component: () => import('../views/gameplay/PtIndex.vue') },
  { path: '/gameplay/pt/details/:id', name: 'ptDetails', component: () => import('../views/gameplay/PtDetails.vue') },
  { path: '/gameplay/pt/ranking', name: 'ptRanking', component: () => import('../views/gameplay/PtRanking.vue') },
  { path: '/gameplay/welfarePool', name: 'welfarePoolIndex', component: () => import('../views/gameplay/WelfarePoolIndex.vue') },
  { path: '/gameplay/welfarePool/detail/:id', name: 'welfarePoolDetail', component: () => import('../views/gameplay/WelfarePoolDetail.vue') },
  { path: '/gameplay/welfare/createRoom', name: 'welfareCreateRoom', component: () => import('../views/gameplay/WelfareCreateRoom.vue') },
  { path: '/gameplay/welfare/details/:id', name: 'welfareDetails', component: () => import('../views/gameplay/WelfareDetails.vue') },
  { path: '/gameplay/welfare/chooseGift', name: 'welfareChooseGift', component: () => import('../views/gameplay/WelfareChooseGift.vue') },
  { path: '/gameplay/ranking', name: 'rankingIndex', component: () => import('../views/gameplay/RankingIndex.vue') },

  // ==================== 功能页 ====================
  { path: '/features/taskCenter', name: 'taskCenter', component: () => import('../views/features/TaskCenter.vue') },
  { path: '/features/address', name: 'addressIndex', component: () => import('../views/features/AddressIndex.vue') },
  { path: '/features/address/edit/:id?', name: 'addressEdit', component: () => import('../views/features/AddressEdit.vue') },
  { path: '/features/exchange', name: 'exchangeCenter', component: () => import('../views/features/ExchangeCenter.vue') },
  { path: '/features/balance', name: 'balanceIndex', component: () => import('../views/features/BalanceIndex.vue') },
  { path: '/features/recharge', name: 'rechargeIndex', component: () => import('../views/features/RechargeIndex.vue') },
  { path: '/features/recharge/detail/:id', name: 'rechargeDetail', component: () => import('../views/features/RechargeDetail.vue') },
  { path: '/features/withdrawal', name: 'withdrawalIndex', component: () => import('../views/features/WithdrawalIndex.vue') },
  { path: '/features/realNameAuth', name: 'realNameAuth', component: () => import('../views/features/RealNameAuth.vue') },
  { path: '/features/accountSecurity', name: 'accountSecurity', component: () => import('../views/features/AccountSecurity.vue') },
  { path: '/features/receipt', name: 'receiptIndex', component: () => import('../views/features/ReceiptIndex.vue') },
  { path: '/features/message', name: 'messageIndex', component: () => import('../views/features/MessageIndex.vue') },
  { path: '/features/onlineService', name: 'onlineService', component: () => import('../views/features/OnlineService.vue') },

  // ==================== 协议 / 帮助 ====================
  { path: '/info/protocols', name: 'protocolList', component: () => import('../views/info/ProtocolList.vue') },
  { path: '/info/protocol/:id', name: 'protocolDetail', component: () => import('../views/info/ProtocolDetail.vue') },
  { path: '/info/promotion', name: 'promotionIndex', component: () => import('../views/info/PromotionIndex.vue') },
  { path: '/info/promotion/:id', name: 'promotionDetail', component: () => import('../views/info/PromotionDetail.vue') },
  { path: '/info/rules', name: 'rulesIndex', component: () => import('../views/info/RulesIndex.vue') },
  { path: '/info/faq', name: 'faqIndex', component: () => import('../views/info/FaqIndex.vue') },
  { path: '/info/about', name: 'about', component: () => import('../views/info/About.vue') },
  { path: '/info/feedback', name: 'feedback', component: () => import('../views/info/Feedback.vue') },

  // ==================== 首页类 ====================
  { path: '/pages/home/codeBonus/index', name: 'codeBonus', component: () => import('../views/home/CodeBonus.vue') },
  { path: '/pages/home/dailyBenefits/index', name: 'dailyBenefits', component: () => import('../views/home/DailyBenefits.vue') },
  { path: '/pages/home/hotBox/index', name: 'hotBox', component: () => import('../views/home/HotBox.vue') },
  { path: '/pages/home/newsContent/index', name: 'newsContent', component: () => import('../views/home/NewsContent.vue') },
  { path: '/pages/home/webView/index', name: 'webView', component: () => import('../views/home/WebView.vue') },
  { path: '/pages/home/weekLimit/index', name: 'weekLimit', component: () => import('../views/home/WeekLimit.vue') },

  // ==================== 我的类 ====================
  { path: '/pages/my/agreement/index', name: 'agreement', component: () => import('../views/my/Agreement.vue') },
  { path: '/pages/my/complaint/detail', name: 'complaintDetail', component: () => import('../views/my/complaint/ComplaintDetail.vue') },
  { path: '/pages/my/complaint/index', name: 'complaintIndex', component: () => import('../views/my/complaint/ComplaintIndex.vue') },
  { path: '/pages/my/complaint/policy', name: 'complaintPolicy', component: () => import('../views/my/complaint/ComplaintPolicy.vue') },
  { path: '/pages/my/complaint/submit', name: 'complaintSubmit', component: () => import('../views/my/complaint/ComplaintSubmit.vue') },
  { path: '/pages/my/gift/index', name: 'gift', component: () => import('../views/my/Gift.vue') },
  { path: '/pages/my/invite/balance', name: 'inviteBalance', component: () => import('../views/my/invite/InviteBalance.vue') },
  { path: '/pages/my/invite/record', name: 'inviteRecord', component: () => import('../views/my/invite/InviteRecord.vue') },
  { path: '/pages/my/invite/withdraw', name: 'inviteWithdraw', component: () => import('../views/my/invite/InviteWithdraw.vue') },
  { path: '/pages/my/login', name: 'myLogin', component: () => import('../views/my/MyLogin.vue') },
  { path: '/pages/my/orderDetails/index', name: 'orderDetails', component: () => import('../views/my/OrderDetails.vue') },
  { path: '/pages/my/points/index', name: 'points', component: () => import('../views/my/Points.vue') },
  { path: '/pages/my/privacy/index', name: 'privacy', component: () => import('../views/my/Privacy.vue') },
  { path: '/pages/my/setUp/index', name: 'setUp', component: () => import('../views/my/SetUp.vue') },
  { path: '/pages/my/team/index', name: 'team', component: () => import('../views/my/Team.vue') },
  { path: '/pages/my/userInfo/index', name: 'userInfo', component: () => import('../views/my/UserInfo.vue') },
  { path: '/pages/my/vip/pointsGoodsInfo', name: 'vipPointsGoodsInfo', component: () => import('../views/my/vip/VipPointsGoodsInfo.vue') },
  { path: '/pages/my/vip/pointsMall', name: 'vipPointsMall', component: () => import('../views/my/vip/VipPointsMall.vue') },
  { path: '/pages/my/xyb/index', name: 'xyb', component: () => import('../views/my/Xyb.vue') },

  // ==================== 支付/商城/仓库类 ====================
  { path: '/pages/payment/result', name: 'paymentResult', component: () => import('../views/payment/Result.vue') },
  { path: '/pages/shop/advanced', name: 'shopAdvanced', component: () => import('../views/shop/Advanced.vue') },
  { path: '/pages/shop/classGoodsList', name: 'classGoodsList', component: () => import('../views/shop/ClassGoodsList.vue') },
  { path: '/pages/shop/confirmOrder', name: 'confirmOrder', component: () => import('../views/shop/ConfirmOrder.vue') },
  { path: '/pages/shop/goodsDetails', name: 'goodsDetails', component: () => import('../views/shop/GoodsDetails.vue') },
  { path: '/pages/shop/paySuccess', name: 'paySuccess', component: () => import('../views/shop/PaySuccess.vue') },
  { path: '/pages/warehouse/pickOrder', name: 'pickOrder', component: () => import('../views/warehouse/PickOrder.vue') },
  { path: '/pages/warehouse/transferLog', name: 'transferLog', component: () => import('../views/warehouse/TransferLog.vue') },

  // ==================== 原版路径别名（兼容 hash 路由）====================
  { path: '/pages/home/boxDetails/index', redirect: legacyDetail('boxDetail', ['id','box_id','blind_box_id']) },
  { path: '/pages/home/boxList/index', redirect: '/' },
  { path: '/pages/home/ddp/index', redirect: '/gameplay/ddp' },
  { path: '/pages/home/ddp/peizeList', redirect: '/gameplay/ddp/prizeList' },
  { path: '/pages/home/lord/index', redirect: '/gameplay/lord' },
  { path: '/pages/home/luckyBag/index', redirect: '/gameplay/luckyBag' },
  { path: '/pages/home/openBox/index', redirect: legacyOpenBox },
  { path: '/pages/home/pt/details', redirect: legacyDetail('ptDetails', ['id','box_id','blind_box_id']) },
  { path: '/pages/home/pt/index', redirect: '/gameplay/pt' },
  { path: '/pages/home/pt/ranking', redirect: '/gameplay/pt/ranking' },
  { path: '/pages/home/ranking/index', redirect: '/gameplay/ranking' },
  { path: '/pages/home/ring/index', redirect: '/gameplay/ring' },
  { path: '/pages/home/welfarePool/index', redirect: '/gameplay/welfarePool' },
  { path: '/pages/home/welfarePool/welfarePoolDetail', redirect: legacyDetail('welfarePoolDetail', ['id','box_id','blind_box_id']) },
  { path: '/pages/home/yfs/changeBox', redirect: '/gameplay/yfs/changeBox' },
  { path: '/pages/home/yfs/index', redirect: '/gameplay/yfs' },
  { path: '/pages/login', redirect: '/login' },
  { path: '/pages/my/address/form', redirect: legacyAddress },
  { path: '/pages/my/address/index', redirect: '/features/address' },
  { path: '/pages/my/balance/index', redirect: '/features/balance' },
  { path: '/pages/my/certification/index', redirect: '/features/realNameAuth' },
  { path: '/pages/my/coupon/index', redirect: '/coupon' },
  { path: '/pages/my/invite/index', redirect: '/invite' },
  { path: '/pages/my/myOrder/index', redirect: '/order' },
  { path: '/pages/my/signIn/index', redirect: '/signIn' },
  { path: '/pages/my/vip/index', redirect: '/vip' },
  { path: '/pages/tabbar/home', redirect: '/' },
  { path: '/pages/tabbar/my', redirect: '/my' },
  { path: '/pages/tabbar/shop', redirect: '/shop' },
  { path: '/pages/tabbar/warehouse/index', redirect: '/warehouse' },
  { path: '/pages/tabbar/welfare', redirect: '/welfare' },
  { path: '/pages/welfare/chooseGift', redirect: '/gameplay/welfare/chooseGift' },
  { path: '/pages/welfare/createRoom', redirect: '/gameplay/welfare/createRoom' },
  { path: '/pages/welfare/details', redirect: legacyDetail('welfareDetails', ['id','room_id']) }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

// 路由守卫

// 区域维护守卫（J21/约束 B11）：BR 等维护区跳转维护页（force_region 参数供测试）
let _regionPolicy = null
// 旧玩法入口下线守卫（任务卡 K20 / B10）：MX 站隐藏旧玩法页（env 可恢复）
// P0 修复：process.env 在浏览器运行时不存在（Vite build 静态替换才通过，dev 直接白屏）→ import.meta.env
const LEGACY_GAMEPLAY_ON = import.meta.env.V6_LEGACY_GAMEPLAY === 'on'
router.beforeEach((to, from, next) => {
  if (!LEGACY_GAMEPLAY_ON && /^(yfs|ddp|lord|ring|pt|welfarePool|welfare)/.test(to.path)) {
    return next('/shop')
  }
  next()
})

router.beforeEach(async (to, from, next) => {
  if (to.name === 'maintenanceBr') return next()
  try {
    if (!_regionPolicy) {
      const { default: api } = await import('../utils/api')
      const force = new URLSearchParams(window.location.search).get('force_region') || ''
      // api 实例 baseURL 已是 /api：此前写成 '/api/track/…' 实际请求 /api/api/track/… → 404 被吞，
      // 导致区域策略（BR/AR 维护页跳转、国别联动）从未生效
      const r = await api.get('/track/region-policy' + (force ? '?country=' + force : ''))
      _regionPolicy = r.data
      // E02：geo 国别落 storage 供 detectLocale 首访后联动（无手动偏好才切换）
      try {
        const { localeForCountry, i18n } = await import('../utils/i18n')
        localStorage.setItem('v6_geo_country', _regionPolicy.region || 'MX')
        const saved = localStorage.getItem('v6_locale')
        if (!saved && _regionPolicy.region) i18n.global.locale.value = localeForCountry(_regionPolicy.region)
      } catch (e) { /* 语言联动失败不阻断 */ }
    }
    // E01：维护态=API 标记 maintenance，或 region_open===false（不在开放白名单；旧 API 无该字段时 undefined 不触发兜底放行）
    if (_regionPolicy && (_regionPolicy.maintenance || _regionPolicy.region_open === false)) return next('/maintenance-br')
  } catch (e) { /* 策略接口失败不阻断访问 */ }
  next()
})

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token')
  const needAuth = [
    'balance', 'withdraw', 'myOrders', 'address', 'signIn', 'coupon', 'invite',
    'taskCenter', 'addressIndex', 'addressEdit', 'exchangeCenter', 'balanceIndex',
    'rechargeIndex', 'rechargeDetail', 'withdrawalIndex', 'realNameAuth',
    'accountSecurity', 'receiptIndex', 'messageIndex', 'onlineService',
    'welfareCreateRoom', 'welfareDetails', 'welfareChooseGift',
    'feedback', 'ddpPrizeList', 'ptRanking', 'rankingIndex',
    'codeBonus', 'dailyBenefits', 'hotBox', 'newsContent', 'webView', 'weekLimit',
    'agreement', 'complaintDetail', 'complaintIndex', 'complaintPolicy', 'complaintSubmit',
    'gift', 'inviteBalance', 'inviteRecord', 'inviteWithdraw', 'myLogin',
    'orderDetails', 'points', 'privacy', 'setUp', 'team', 'userInfo',
    'vipPointsGoodsInfo', 'vipPointsMall', 'xyb',
    'paymentResult', 'shopAdvanced', 'classGoodsList', 'confirmOrder',
    'goodsDetails', 'paySuccess', 'pickOrder', 'transferLog',
    // 充值 / 出金 / 出金记录：此前不在名单里，游客可直达出金页，填完表单提交得到 401 且没有任何反馈。
    // 升级 / 开盒结果 / 对战房间 / BR 房间：都是针对「自己的奖品或自己所在的房间」的页面，游客直达只会得到 401 与空页
    'payMx', 'cashout', 'cashoutLog', 'upgradeIndex', 'openBox', 'battleRoom', 'brRoom',
    // 福利池详情（旧玩法页）：挂载即请求详情，游客直达会被这个 401 带到登录页
    'welfarePoolDetail'
  ]

  if (needAuth.includes(to.name) && !token) {
    window.dispatchEvent(new Event('mx:open-gate')) // 注册门（J25：未登录访问需登录动作）
    next({ name: 'login' })
  } else {
    next()
  }
})

export default router
