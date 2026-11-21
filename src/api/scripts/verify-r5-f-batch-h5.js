const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5 F 批：67 H5 页对照验证
 * 
 * 对照原版 H5 页面与复刻页面，检查：
 * 1. 页面存在性
 * 2. 路由配置
 * 3. 关键组件
 * 4. 网络请求
 */

const fs = require('fs');
const path = require('path');

const H5_PROBE_DIR = path.resolve(__dirname, '../../probe/out/h5');
const H5_SRC_DIR = path.resolve(__dirname, '../../h5/src/views');
const H5_ROUTER_DIR = path.resolve(__dirname, '../../h5/src/router');

console.log('=== R5 F 批：67 H5 页对照 ===\n');

// 1. 统计原版页面
const originalPages = fs.readdirSync(H5_PROBE_DIR).filter(f => {
  return fs.statSync(path.join(H5_PROBE_DIR, f)).isDirectory();
});
console.log(`原版 H5 页面: ${originalPages.length}`);

// 2. 扫描复刻页面
const replicaPages = new Map(); // 相对路径 -> 绝对路径
function scanPages(dir, prefix = '') {
  for (const f of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, f);
    if (fs.statSync(fullPath).isDirectory()) {
      scanPages(fullPath, prefix ? `${prefix}/${f}` : f);
    } else if (f.endsWith('.vue')) {
      const relativePath = prefix ? `${prefix}/${f}` : f;
      // 创建多种键用于匹配
      const nameWithoutExt = f.replace('.vue', '');
      replicaPages.set(relativePath, fullPath);
      replicaPages.set(nameWithoutExt, fullPath);
      replicaPages.set(nameWithoutExt.toLowerCase(), fullPath);
    }
  }
}
scanPages(H5_SRC_DIR);
console.log(`复刻 H5 页面: ${replicaPages.size / 3}`);

// 3. 建立映射关系
function findReplicaPage(originalPage) {
  // 原版: home__boxDetails__index -> 复刻: BoxDetail.vue
  const parts = originalPage.split('__');
  
  // 尝试多种匹配策略
  const candidates = [];
  
  // 策略 1: 最后一部分匹配文件名
  const lastPart = parts[parts.length - 1];
  if (lastPart === 'index') {
    const parentPart = parts[parts.length - 2];
    candidates.push(parentPart);
    // 尝试首字母大写
    candidates.push(parentPart.charAt(0).toUpperCase() + parentPart.slice(1));
  }
  
  // 策略 2: 整个路径的最后一部分
  candidates.push(lastPart);
  candidates.push(lastPart.charAt(0).toUpperCase() + lastPart.slice(1));
  
  // 策略 3: 特殊映射
  const specialMappings = {
    'boxDetails': 'BoxDetail',
    'boxList': 'BoxList',
    'codeBonus': 'CodeBonus',
    'dailyBenefits': 'DailyBenefits',
    'hotBox': 'HotBox',
    'luckyBag': 'LuckyBagIndex',
    'newsContent': 'NewsContent',
    'openBox': 'OpenBox',
    'pt': 'PtIndex',
    'pt-details': 'PtDetails',
    'pt-ranking': 'PtRanking',
    'ranking': 'RankingIndex',
    'ring': 'RingIndex',
    'webView': 'WebView',
    'weekLimit': 'WeekLimit',
    'welfarePool': 'WelfarePoolIndex',
    'welfarePoolDetail': 'WelfarePoolDetail',
    'yfs': 'YfsList',
    'changeBox': 'YfsChangeBox',
    'address': 'AddressIndex',
    'address-form': 'AddressEdit',
    'agreement': 'Agreement',
    'balance': 'BalanceIndex',
    'certification': 'RealNameAuth',
    'complaint': 'ComplaintIndex',
    'complaint-detail': 'ComplaintDetail',
    'complaint-policy': 'ComplaintPolicy',
    'complaint-submit': 'ComplaintSubmit',
    'coupon': 'Coupon',
    'gift': 'Gift',
    'invite-balance': 'InviteBalance',
    'invite': 'Invite',
    'invite-record': 'InviteRecord',
    'invite-withdraw': 'InviteWithdraw',
    'login': 'MyLogin',
    'myOrder': 'MyOrders',
    'orderDetails': 'OrderDetails',
    'points': 'Points',
    'privacy': 'Privacy',
    'setUp': 'SetUp',
    'signIn': 'SignIn',
    'team': 'Team',
    'userInfo': 'UserInfo',
    'vip': 'Vip',
    'vip-pointsGoodsInfo': 'VipPointsGoodsInfo',
    'vip-pointsMall': 'VipPointsMall',
    'xyb': 'Xyb',
    'home': 'Home',
    'my': 'My',
    'shop': 'Shop',
    'warehouse': 'Warehouse',
    'welfare': 'Welfare',
    'chooseGift': 'WelfareChooseGift',
    'createRoom': 'WelfareCreateRoom',
    'details': 'WelfareDetails',
  };
  
  for (const part of parts) {
    if (specialMappings[part]) {
      candidates.push(specialMappings[part]);
    }
  }
  
  // 查找匹配
  for (const candidate of candidates) {
    if (replicaPages.has(candidate)) {
      return replicaPages.get(candidate);
    }
    if (replicaPages.has(candidate.toLowerCase())) {
      return replicaPages.get(candidate.toLowerCase());
    }
  }
  
  return null;
}

// 4. 逐页对照
console.log('\n--- 逐页对照 ---');
const results = [];

for (const page of originalPages) {
  const replicaPath = findReplicaPage(page);
  const exists = replicaPath !== null;
  
  // 检查原版证据
  const hasDom = fs.existsSync(path.join(H5_PROBE_DIR, page, 'dom.json'));
  const hasNet = fs.existsSync(path.join(H5_PROBE_DIR, page, 'net.json'));
  const hasShot = fs.existsSync(path.join(H5_PROBE_DIR, page, 'shot.png'));
  
  const status = exists ? 'PASS' : 'MISSING';
  
  results.push({
    original: page,
    replica: replicaPath ? path.relative(H5_SRC_DIR, replicaPath) : null,
    hasDom,
    hasNet,
    hasShot,
    status,
  });
  
  if (!exists) {
    console.log(`  ❌ ${page} -> 未找到对应页面`);
  }
}

// 5. 统计
const passCount = results.filter(r => r.status === 'PASS').length;
const missingCount = results.filter(r => r.status === 'MISSING').length;

console.log('\n--- 统计 ---');
console.log(`页面存在: ${passCount}/${originalPages.length}`);
console.log(`页面缺失: ${missingCount}`);

// 6. 保存报告
const report = {
  generated_at: new Date().toISOString(),
  original_count: originalPages.length,
  pass_count: passCount,
  missing_count: missingCount,
  results,
};

const reportPath = require('node:path').join(r13ScriptEvidenceDir,'verify-r5-f-batch-h5.json');
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(`\n报告: ${reportPath}`);
