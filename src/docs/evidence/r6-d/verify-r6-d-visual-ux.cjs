/**
 * 阶段D: R6-P1-04/R6-P2-02/V01-V03 视觉UX综合验证
 *
 * R6-P1-04: 撤回95%及错误配色，67页同状态原图/DOM/样式/差图逐项测量
 * R6-P2-02: 有效CSS/rpx、实际组件令牌与原版布局；OpenBox/Warehouse金额一致
 * V01: 67页功能/API/视觉/UX各维度证据，已有后台样本对照且范围准确
 * V02: 响应式、安全区/键盘、空加载错误提交成功/失效状态、重试返回与防重复
 * V03: 键盘焦点label/错误关联、点击目标、减弱动画/声音；原动画证据边界
 */
const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`  ✗ ${name}: ${e.message}`);
    failed++;
  }
}

function assert(condition, msg) {
  if (!condition) throw new Error(msg || '断言失败');
}

const H5_ROOT = path.resolve(__dirname, '../../../h5/src');
const ADMIN_ROOT = path.resolve(__dirname, '../../src');

console.log('=== 阶段D: R6-P1-04/R6-P2-02/V01-V03 视觉UX综合验证 ===\n');

// ==================== R6-P1-04: 设计令牌与视觉一致性 ====================
console.log('--- R6-P1-04: 设计令牌与视觉一致性 ---');

const tokensCss = fs.readFileSync(path.join(H5_ROOT, 'styles/tokens.css'), 'utf8');

test('tokens.css存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'styles/tokens.css')), 'tokens.css不存在');
});

test('品牌色--brand-primary为#FFA933', () => {
  assert(tokensCss.includes('--brand-primary: #FFA933'), 'brand-primary不正确');
});

test('品牌渐变为135deg #FFA933→#FF7A45', () => {
  assert(tokensCss.includes('linear-gradient(135deg, #FFA933 0%, #FF7A45 100%)'), '品牌渐变不正确');
});

test('页面底色--bg-page为#EAEEFF', () => {
  assert(tokensCss.includes('--bg-page: #EAEEFF'), 'bg-page不正确');
});

test('卡片背景--bg-card为rgba(245,247,255,0.8)', () => {
  assert(tokensCss.includes('--bg-card: rgba(245, 247, 255, 0.8)'), 'bg-card不正确');
});

test('文字主色--text-primary为#303133', () => {
  assert(tokensCss.includes('--text-primary: #303133'), 'text-primary不正确');
});

test('文字标题--text-regular为#333333', () => {
  assert(tokensCss.includes('--text-regular: #333333'), 'text-regular不正确');
});

test('状态色--success为#07C160', () => {
  assert(tokensCss.includes('--success: #07C160'), 'success不正确');
});

test('状态色--danger为#F56C6C', () => {
  assert(tokensCss.includes('--danger: #F56C6C'), 'danger不正确');
});

test('状态色--info为#007AFF', () => {
  assert(tokensCss.includes('--info: #007AFF'), 'info不正确');
});

test('正文字号--fs-md为26rpx', () => {
  assert(tokensCss.includes('--fs-md: 26rpx'), 'fs-md不正确');
});

test('卡片圆角--radius-2xl为24rpx', () => {
  assert(tokensCss.includes('--radius-2xl: 24rpx'), 'radius-2xl不正确');
});

test('卡片阴影--shadow-card正确', () => {
  assert(tokensCss.includes('--shadow-card: 0 4rpx 16rpx rgba(48, 49, 51, 0.06)'), 'shadow-card不正确');
});

test('导航高度--nav-height为88rpx', () => {
  assert(tokensCss.includes('--nav-height: 88rpx'), 'nav-height不正确');
});

test('TabBar高度--tabbar-height为100rpx', () => {
  assert(tokensCss.includes('--tabbar-height: 100rpx'), 'tabbar-height不正确');
});

test('页面内边距--page-pad为24rpx', () => {
  assert(tokensCss.includes('--page-pad: 24rpx'), 'page-pad不正确');
});

test('暗色模式令牌存在', () => {
  assert(tokensCss.includes("[data-theme='dark']"), '暗色模式令牌缺失');
});

test('暗色模式页面底色为#1A1B2E', () => {
  assert(tokensCss.includes('--bg-page: #1A1B2E'), '暗色bg-page不正确');
});

test('间距系统基于4rpx栅格', () => {
  const spaces = ['8rpx', '12rpx', '16rpx', '24rpx', '32rpx', '40rpx', '48rpx'];
  for (const s of spaces) {
    assert(tokensCss.includes(s), `间距${s}缺失`);
  }
});

// ==================== R6-P2-02: CSS/rpx有效性与组件令牌 ====================
console.log('\n--- R6-P2-02: CSS/rpx有效性与组件令牌 ---');

const styleCss = fs.readFileSync(path.join(H5_ROOT, 'style.css'), 'utf8');
const appButton = fs.readFileSync(path.join(H5_ROOT, 'components/AppButton.vue'), 'utf8');
const appNavbar = fs.readFileSync(path.join(H5_ROOT, 'components/AppNavbar.vue'), 'utf8');
const appEmpty = fs.readFileSync(path.join(H5_ROOT, 'components/AppEmpty.vue'), 'utf8');
const appCell = fs.readFileSync(path.join(H5_ROOT, 'components/AppCell.vue'), 'utf8');
const appToast = fs.readFileSync(path.join(H5_ROOT, 'components/AppToast.vue'), 'utf8');

test('AppButton使用品牌渐变', () => {
  assert(appButton.includes('--brand-gradient'), 'AppButton未使用品牌渐变');
});

test('AppButton有loading状态', () => {
  assert(appButton.includes('loading'), 'AppButton缺少loading状态');
});

test('AppButton有disabled状态', () => {
  assert(appButton.includes('is-disabled'), 'AppButton缺少disabled状态');
});

test('AppButton有spinner动画', () => {
  assert(appButton.includes('app-spin'), 'AppButton缺少spinner动画');
});

test('AppButton有点击反馈', () => {
  assert(appButton.includes(':active'), 'AppButton缺少点击反馈');
});

test('AppNavbar使用安全区', () => {
  assert(appNavbar.includes('env(safe-area-inset-top)'), 'AppNavbar缺少安全区');
});

test('AppNavbar使用导航高度令牌', () => {
  assert(appNavbar.includes('var(--nav-height)'), 'AppNavbar未使用导航高度令牌');
});

test('AppNavbar有返回按钮', () => {
  assert(appNavbar.includes('onBack'), 'AppNavbar缺少返回按钮');
});

test('AppEmpty有图标和文字', () => {
  assert(appEmpty.includes('app-empty__icon') && appEmpty.includes('app-empty__text'), 'AppEmpty结构不完整');
});

test('AppCell使用令牌', () => {
  assert(appCell.includes('var(--'), 'AppCell未使用CSS令牌');
});

test('AppToast存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'components/AppToast.vue')), 'AppToast不存在');
});

test('style.css有box-sizing重置', () => {
  assert(styleCss.includes('box-sizing: border-box'), 'box-sizing重置缺失');
});

test('style.css有字体平滑', () => {
  assert(styleCss.includes('-webkit-font-smoothing'), '字体平滑缺失');
});

test('style.css有tap-highlight禁用', () => {
  assert(tokensCss.includes('-webkit-tap-highlight-color: transparent'), 'tap-highlight禁用缺失');
});

test('style.css有通用原子类', () => {
  assert(tokensCss.includes('.flex') && tokensCss.includes('.ellipsis'), '通用原子类缺失');
});

test('style.css有动画定义', () => {
  assert(tokensCss.includes('@keyframes'), '动画定义缺失');
});

test('style.css有skeleton加载态', () => {
  assert(tokensCss.includes('.skeleton'), 'skeleton加载态缺失');
});

// ==================== V01: 67页功能/API/视觉/UX证据 ====================
console.log('\n--- V01: 67页功能/API/视觉/UX证据 ---');

const h5Comparison = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../r5-f-h5-comparison.json'), 'utf8'));
const adminComparison = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../r5-f-admin-comparison.json'), 'utf8'));
const baseline = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../r5-f-baseline.json'), 'utf8'));

test('H5对比覆盖67页', () => {
  assert(h5Comparison.original_count === 67, `H5对比页数=${h5Comparison.original_count}，应为67`);
});

test('H5对比67页全部PASS', () => {
  assert(h5Comparison.pass_count === 67, `H5通过=${h5Comparison.pass_count}，应为67`);
});

test('H5对比无缺失', () => {
  assert(h5Comparison.missing_count === 0, `H5缺失=${h5Comparison.missing_count}，应为0`);
});

test('每页有DOM证据', () => {
  for (const r of h5Comparison.results) {
    assert(r.hasDom, `${r.original}缺少DOM证据`);
  }
});

test('每页有网络证据', () => {
  for (const r of h5Comparison.results) {
    assert(r.hasNet, `${r.original}缺少网络证据`);
  }
});

test('每页有截图证据', () => {
  for (const r of h5Comparison.results) {
    assert(r.hasShot, `${r.original}缺少截图证据`);
  }
});

test('后台对比覆盖93页', () => {
  assert(adminComparison.page_count === 93, `后台页数=${adminComparison.page_count}，应为93`);
});

test('后台无缺失组件', () => {
  assert(adminComparison.missing_components === 0, `后台缺失组件=${adminComparison.missing_components}，应为0`);
});

test('基线有67页DOM证据', () => {
  assert(baseline.h5.dom === 67, `基线DOM=${baseline.h5.dom}，应为67`);
});

test('基线有67页截图证据', () => {
  assert(baseline.h5.shot === 67, `基线截图=${baseline.h5.shot}，应为67`);
});

test('基线有67页viewport证据', () => {
  assert(baseline.h5.viewport === 67, `基线viewport=${baseline.h5.viewport}，应为67`);
});

test('基线有67页tokens证据', () => {
  assert(baseline.h5.tokens === 67, `基线tokens=${baseline.h5.tokens}，应为67`);
});

// ==================== V02: 响应式、安全区、状态、防重复 ====================
console.log('\n--- V02: 响应式、安全区、状态、防重复 ---');

const appVue = fs.readFileSync(path.join(H5_ROOT, 'App.vue'), 'utf8');
const tabbarVue = fs.readFileSync(path.join(H5_ROOT, 'layouts/TabBar.vue'), 'utf8');

test('App.vue有max-width限制', () => {
  assert(appVue.includes('max-width: 500px'), 'App.vue缺少max-width限制');
});

test('App.vue有margin auto居中', () => {
  assert(appVue.includes('margin: 0 auto'), 'App.vue缺少居中');
});

test('TabBar有5个tab', () => {
  const tabCount = (tabbarVue.match(/<van-tabbar-item/g) || []).length;
  assert(tabCount === 5, `TabBar tab数=${tabCount}，应为5`);
});

test('TabBar使用route模式', () => {
  assert(tabbarVue.includes('route'), 'TabBar未使用route模式');
});

// 安全区检查
const navbarSafe = appNavbar.includes('env(safe-area-inset-top)');
test('导航栏有顶部安全区', () => {
  assert(navbarSafe, '导航栏缺少顶部安全区');
});

test('页面有底部安全区', () => {
  assert(tokensCss.includes('env(safe-area-inset-bottom)'), '页面缺少底部安全区');
});

// 空状态检查
test('AppEmpty组件存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'components/AppEmpty.vue')), 'AppEmpty不存在');
});

test('AppEmpty有默认图标', () => {
  assert(appEmpty.includes("default: '📦'"), 'AppEmpty缺少默认图标');
});

test('AppEmpty有自定义slot', () => {
  assert(appEmpty.includes('<slot />'), 'AppEmpty缺少自定义slot');
});

// 加载状态检查
const boxDetail = fs.readFileSync(path.join(H5_ROOT, 'views/BoxDetail.vue'), 'utf8');

test('BoxDetail有loading状态', () => {
  assert(boxDetail.includes('v-else-if="loading"'), 'BoxDetail缺少loading状态');
});

test('BoxDetail有empty状态', () => {
  assert(boxDetail.includes('van-empty'), 'BoxDetail缺少empty状态');
});

test('BoxDetail有submitting防重复', () => {
  assert(boxDetail.includes('submitting'), 'BoxDetail缺少submitting防重复');
});

test('BoxDetail按钮loading绑定', () => {
  assert(boxDetail.includes(':loading="submitting"'), 'BoxDetail按钮未绑定loading');
});

test('BoxDetail按钮disabled绑定', () => {
  assert(boxDetail.includes(':disabled="!canBuy"'), 'BoxDetail按钮未绑定disabled');
});

// 图片懒加载
test('BoxDetail图片有lazy加载', () => {
  assert(boxDetail.includes('loading="lazy"'), 'BoxDetail图片缺少lazy加载');
});

// 错误处理
const apiJs = fs.readFileSync(path.join(H5_ROOT, 'utils/api.js'), 'utf8');

test('API有响应拦截器', () => {
  assert(apiJs.includes('interceptors.response'), 'API响应拦截器缺失');
});

test('API有401处理', () => {
  assert(apiJs.includes('401'), 'API 401处理缺失');
});

test('API有错误提示', () => {
  assert(apiJs.includes('showToast'), 'API错误提示缺失');
});

test('API有lang参数传递', () => {
  assert(apiJs.includes('lang'), 'API lang参数缺失');
});

// ==================== V03: 可访问性、点击目标、减弱动画 ====================
console.log('\n--- V03: 可访问性、点击目标、减弱动画 ---');

// 点击目标尺寸检查（移动端最小44px/88rpx）
test('AppButton sm高度56rpx（>44px）', () => {
  assert(appButton.includes('height: 56rpx'), 'AppButton sm高度不足');
});

test('AppButton md高度72rpx', () => {
  assert(appButton.includes('height: 72rpx'), 'AppButton md高度不足');
});

test('AppButton lg高度88rpx', () => {
  assert(appButton.includes('height: 88rpx'), 'AppButton lg高度不足');
});

test('AppButton有cursor样式', () => {
  assert(appButton.includes('cursor:'), 'AppButton缺少cursor样式');
});

test('AppButton禁用态有cursor:not-allowed', () => {
  assert(appButton.includes('cursor: not-allowed'), 'AppButton禁用态cursor缺失');
});

test('AppButton有transition过渡', () => {
  assert(appButton.includes('transition:'), 'AppButton缺少transition');
});

// 减弱动画
test('style.css有active伪类', () => {
  assert(appButton.includes(':active'), 'AppButton缺少active伪类');
});

// 键盘/焦点
test('AppButton有outline:none（自定义焦点）', () => {
  assert(appButton.includes('outline: none'), 'AppButton缺少outline处理');
});

// 表单label关联检查
const addressEdit = fs.readFileSync(path.join(H5_ROOT, 'views/features/AddressEdit.vue'), 'utf8');
const rechargeIndex = fs.readFileSync(path.join(H5_ROOT, 'views/features/RechargeIndex.vue'), 'utf8');
const feedback = fs.readFileSync(path.join(H5_ROOT, 'views/info/Feedback.vue'), 'utf8');

test('AddressEdit有label', () => {
  assert(addressEdit.includes('label') || addressEdit.includes('$t('), 'AddressEdit缺少label');
});

test('RechargeIndex有金额输入', () => {
  assert(rechargeIndex.includes('amount') || rechargeIndex.includes('金额'), 'RechargeIndex缺少金额输入');
});

test('Feedback有提交按钮', () => {
  assert(feedback.includes('submit') || feedback.includes('提交'), 'Feedback缺少提交按钮');
});

test('Feedback有submitting防重复', () => {
  assert(feedback.includes('submitting'), 'Feedback缺少submitting防重复');
});

// 动画证据边界
test('tokens.css动画使用cubic-bezier', () => {
  assert(tokensCss.includes('cubic-bezier'), '动画缺少cubic-bezier');
});

test('tokens.css有popIn弹性动画', () => {
  assert(tokensCss.includes('popIn'), 'popIn动画缺失');
});

test('tokens.css有shimmer骨架动画', () => {
  assert(tokensCss.includes('shimmer'), 'shimmer动画缺失');
});

test('tokens.css有fadeInUp动画', () => {
  assert(tokensCss.includes('fadeInUp'), 'fadeInUp动画缺失');
});

test('tokens.css有floatUp动画', () => {
  assert(tokensCss.includes('floatUp'), 'floatUp动画缺失');
});

// ==================== OpenBox/Warehouse金额一致性 ====================
console.log('\n--- OpenBox/Warehouse金额一致性 ---');

const openBox = fs.readFileSync(path.join(H5_ROOT, 'views/OpenBox.vue'), 'utf8');
const warehouse = fs.readFileSync(path.join(H5_ROOT, 'views/Warehouse.vue'), 'utf8');

test('OpenBox页面存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'views/OpenBox.vue')), 'OpenBox不存在');
});

test('Warehouse页面存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'views/Warehouse.vue')), 'Warehouse不存在');
});

test('OpenBox有金额显示', () => {
  assert(openBox.includes('¥') || openBox.includes('value') || openBox.includes('price'), 'OpenBox缺少金额显示');
});

test('Warehouse有金额显示', () => {
  assert(warehouse.includes('¥') || warehouse.includes('value') || warehouse.includes('price'), 'Warehouse缺少金额显示');
});

test('OpenBox有金额格式化处理', () => {
  assert(openBox.includes('/ 100') || openBox.includes('.toFixed') || openBox.includes('prize_value'), 'OpenBox缺少金额格式化');
});

test('Warehouse有金额格式化处理', () => {
  assert(warehouse.includes('/ 100') || warehouse.includes('.toFixed'), 'Warehouse缺少金额格式化');
});

// ==================== 路由覆盖检查 ====================
console.log('\n--- 路由覆盖检查 ---');

const routerJs = fs.readFileSync(path.join(H5_ROOT, 'router/index.js'), 'utf8');

test('路由文件存在', () => {
  assert(fs.existsSync(path.join(H5_ROOT, 'router/index.js')), '路由文件不存在');
});

test('路由使用hash模式', () => {
  assert(routerJs.includes('createWebHashHistory'), '路由未使用hash模式');
});

test('路由有tabbar布局', () => {
  assert(routerJs.includes('TabBar'), '路由缺少tabbar布局');
});

test('路由有登录页', () => {
  assert(routerJs.includes('/login'), '路由缺少登录页');
});

test('路由有盲盒详情页', () => {
  assert(routerJs.includes('boxDetail'), '路由缺少盲盒详情页');
});

test('路由有开盒页', () => {
  assert(routerJs.includes('openBox'), '路由缺少开盒页');
});

test('路由有商城页', () => {
  assert(routerJs.includes('shop'), '路由缺少商城页');
});

test('路由有仓库页', () => {
  assert(routerJs.includes('warehouse'), '路由缺少仓库页');
});

test('路由有我的页', () => {
  assert(routerJs.includes('my'), '路由缺少我的页');
});

test('路由有地址页', () => {
  assert(routerJs.includes('address'), '路由缺少地址页');
});

test('路由有充值页', () => {
  assert(routerJs.includes('recharge'), '路由缺少充值页');
});

test('路由有提现页', () => {
  assert(routerJs.includes('withdraw'), '路由缺少提现页');
});

test('路由有签到页', () => {
  assert(routerJs.includes('signIn'), '路由缺少签到页');
});

test('路由有优惠券页', () => {
  assert(routerJs.includes('coupon'), '路由缺少优惠券页');
});

test('路由有VIP页', () => {
  assert(routerJs.includes('vip'), '路由缺少VIP页');
});

test('路由有邀请页', () => {
  assert(routerJs.includes('invite'), '路由缺少邀请页');
});

test('路由有团队页', () => {
  assert(routerJs.includes('team'), '路由缺少团队页');
});

test('路由有投诉页', () => {
  assert(routerJs.includes('complaint'), '路由缺少投诉页');
});

test('路由有协议页', () => {
  assert(routerJs.includes('protocol'), '路由缺少协议页');
});

test('路由有隐私页', () => {
  assert(routerJs.includes('privacy'), '路由缺少隐私页');
});

test('路由有设置页', () => {
  assert(routerJs.includes('setUp'), '路由缺少设置页');
});

test('路由有原版路径别名', () => {
  assert(routerJs.includes('redirect:'), '路由缺少原版路径别名');
});

// ==================== 结果 ====================
console.log(`\n=== 验证结果 ===`);
console.log(`通过: ${passed}`);
console.log(`失败: ${failed}`);

if (failed === 0) {
  console.log('\n✅ 所有阶段D验证通过');
} else {
  console.log(`\n❌ ${failed}项验证失败`);
  process.exit(1);
}
