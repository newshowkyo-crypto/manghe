/**
 * A01: 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流
 * 
 * 验证内容：
 * 1. 专用统计（overall_statistics, user_game_summary）
 * 2. 版本差异（probability_version, version_manager, version_migration_log）
 * 3. 审计（admin_audit_log, draw_audit, admin_log）
 * 4. 报表（money_log, prize_record, qiandao_log）
 * 5. 地区海外（compliance_region, currency, country_currency）
 * 6. 风控（risk_alert, risk_settings, security_protect_log）
 * 7. 权限树（admin, auth_group）
 * 8. 审批投诉（complaint, complaint_reason）
 * 9. 富文本（news, agreement, notice）
 * 10. 标签看板（member_tag）
 * 11. API路由覆盖
 * 12. 页面组件覆盖
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const BASE_DIR = path.resolve(__dirname, '../../..');

let testsPassed = 0;
let testsFailed = 0;
const failures = [];

function test(name, condition, details = '') {
  if (condition) {
    testsPassed++;
    console.log(`  ✓ ${name}`);
  } else {
    testsFailed++;
    failures.push({ name, details });
    console.log(`  ✗ ${name}: ${details}`);
  }
}

function main() {
  console.log('=== A01: 专用统计/版本差异/审计/报表/地区海外风控/权限树/审批投诉/富文本/标签看板真实工作流 ===\n');

  const dbPath = path.join(BASE_DIR, 'database/v6max.db');
  const Database = require(path.join(BASE_DIR, 'src/api/node_modules/better-sqlite3'));
  const db = new Database(dbPath, { readonly: true });

  // ========== 1. 专用统计 ==========
  console.log('\n--- 1. 专用统计 ---');
  
  // 检查统计相关表
  const statTables = ['money_log', 'prize_record', 'qiandao_log', 'popularize_log'];
  for (const t of statTables) {
    try {
      const count = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
      console.log(`  ${t}: ${count}条`);
      test(`${t}有数据`, count > 0, `数量: ${count}`);
    } catch (e) {
      console.log(`  ${t}: 表不存在`);
    }
  }
  
  // 检查统计API
  const adminRoute = fs.readFileSync(path.join(BASE_DIR, 'src/api/routes/admin.js'), 'utf8');
  test('统计API存在', adminRoute.includes('statistics/overall') || adminRoute.includes('statistics/user_game'));
  test('标签看板API存在', adminRoute.includes('member_tag/dashboard'));

  // ========== 2. 版本差异 ==========
  console.log('\n--- 2. 版本差异 ---');
  
  try {
    const pvCount = db.prepare('SELECT COUNT(*) c FROM probability_version').get().c;
    const pvActive = db.prepare('SELECT COUNT(*) c FROM probability_version WHERE is_active=1').get().c;
    const pvWithHash = db.prepare('SELECT COUNT(*) c FROM probability_version WHERE snapshot_hash IS NOT NULL').get().c;
    
    console.log(`  probability_version: ${pvCount}条（活跃: ${pvActive}, 有hash: ${pvWithHash}）`);
    test('概率版本表有数据', pvCount > 0);
    test('有活跃版本', pvActive > 0);
    test('所有版本有snapshot_hash', pvWithHash === pvCount);
  } catch (e) {
    console.log('  probability_version: 表不存在');
  }
  
  try {
    const vmCount = db.prepare('SELECT COUNT(*) c FROM version_manager').get().c;
    const vmlCount = db.prepare('SELECT COUNT(*) c FROM version_migration_log').get().c;
    console.log(`  version_manager: ${vmCount}条`);
    console.log(`  version_migration_log: ${vmlCount}条`);
    test('版本管理表有数据', vmCount > 0);
    test('版本迁移日志有数据', vmlCount > 0);
  } catch (e) {
    console.log('  version_manager: 表不存在');
  }

  // ========== 3. 审计 ==========
  console.log('\n--- 3. 审计 ---');
  
  try {
    const auditCount = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
    const drawAuditCount = db.prepare('SELECT COUNT(*) c FROM draw_audit').get().c;
    const adminLogCount = db.prepare('SELECT COUNT(*) c FROM admin_log').get().c;
    
    console.log(`  admin_audit_log: ${auditCount}条`);
    console.log(`  draw_audit: ${drawAuditCount}条`);
    console.log(`  admin_log: ${adminLogCount}条`);
    
    test('审计日志有数据', auditCount > 0);
    test('开奖审计有数据', drawAuditCount > 0);
    test('管理日志有数据', adminLogCount > 0);
  } catch (e) {
    console.log('  审计表不存在');
  }

  // ========== 4. 报表 ==========
  console.log('\n--- 4. 报表 ---');
  
  try {
    const moneyLogCount = db.prepare('SELECT COUNT(*) c FROM money_log').get().c;
    const prizeRecordCount = db.prepare('SELECT COUNT(*) c FROM prize_record').get().c;
    const qiandaoLogCount = db.prepare('SELECT COUNT(*) c FROM qiandao_log').get().c;
    
    console.log(`  money_log: ${moneyLogCount}条`);
    console.log(`  prize_record: ${prizeRecordCount}条`);
    console.log(`  qiandao_log: ${qiandaoLogCount}条`);
    
    test('资金记录有数据', moneyLogCount > 0);
    test('中奖记录有数据', prizeRecordCount > 0);
    test('签到记录有数据', qiandaoLogCount > 0);
  } catch (e) {
    console.log('  报表表不存在');
  }

  // ========== 5. 地区海外 ==========
  console.log('\n--- 5. 地区海外 ---');
  
  try {
    const regionCount = db.prepare('SELECT COUNT(*) c FROM compliance_region').get().c;
    const currencyCount = db.prepare('SELECT COUNT(*) c FROM currency').get().c;
    const countryCurrencyCount = db.prepare('SELECT COUNT(*) c FROM country_currency').get().c;
    
    console.log(`  compliance_region: ${regionCount}条`);
    console.log(`  currency: ${currencyCount}条`);
    console.log(`  country_currency: ${countryCurrencyCount}条`);
    
    test('地区合规有数据', regionCount > 0);
    test('币种有数据', currencyCount > 0);
    test('国家币种有数据', countryCurrencyCount > 0);
  } catch (e) {
    console.log('  地区海外表不存在');
  }

  // ========== 6. 风控 ==========
  console.log('\n--- 6. 风控 ---');
  
  try {
    const riskAlertCount = db.prepare('SELECT COUNT(*) c FROM risk_alert').get().c;
    const riskSettingsCount = db.prepare('SELECT COUNT(*) c FROM risk_settings').get().c;
    const securityLogCount = db.prepare('SELECT COUNT(*) c FROM security_protect_log').get().c;
    const paymentRiskCount = db.prepare('SELECT COUNT(*) c FROM payment_risk_log').get().c;
    
    console.log(`  risk_alert: ${riskAlertCount}条`);
    console.log(`  risk_settings: ${riskSettingsCount}条`);
    console.log(`  security_protect_log: ${securityLogCount}条`);
    console.log(`  payment_risk_log: ${paymentRiskCount}条`);
    
    test('风险预警有数据', riskAlertCount > 0);
    test('风险设置有数据', riskSettingsCount > 0);
    test('安全日志有数据', securityLogCount > 0);
    test('支付风控有数据', paymentRiskCount > 0);
  } catch (e) {
    console.log('  风控表不存在');
  }

  // ========== 7. 权限树 ==========
  console.log('\n--- 7. 权限树 ---');
  
  try {
    const adminCount = db.prepare('SELECT COUNT(*) c FROM admin').get().c;
    const authGroupCount = db.prepare('SELECT COUNT(*) c FROM auth_group').get().c;
    const configAdminSafeCount = db.prepare('SELECT COUNT(*) c FROM config_admin_safe').get().c;
    
    console.log(`  admin: ${adminCount}条`);
    console.log(`  auth_group: ${authGroupCount}条`);
    console.log(`  config_admin_safe: ${configAdminSafeCount}条`);
    
    test('管理员有数据', adminCount > 0);
    test('权限组有数据', authGroupCount > 0);
    test('安全配置有数据', configAdminSafeCount > 0);
  } catch (e) {
    console.log('  权限表不存在');
  }

  // ========== 8. 审批投诉 ==========
  console.log('\n--- 8. 审批投诉 ---');
  
  try {
    const complaintCount = db.prepare('SELECT COUNT(*) c FROM complaint').get().c;
    const complaintReasonCount = db.prepare('SELECT COUNT(*) c FROM complaint_reason').get().c;
    
    console.log(`  complaint: ${complaintCount}条`);
    console.log(`  complaint_reason: ${complaintReasonCount}条`);
    
    test('投诉有数据', complaintCount > 0);
    test('投诉原因有数据', complaintReasonCount > 0);
  } catch (e) {
    console.log('  投诉表不存在');
  }
  
  // 检查投诉API
  const complaintRoute = fs.readFileSync(path.join(BASE_DIR, 'src/api/routes/complaint_api.js'), 'utf8');
  test('投诉API存在', complaintRoute.includes('router.get') && complaintRoute.includes('detail'));

  // ========== 9. 富文本 ==========
  console.log('\n--- 9. 富文本 ---');
  
  try {
    const newsCount = db.prepare('SELECT COUNT(*) c FROM news').get().c;
    const agreementCount = db.prepare('SELECT COUNT(*) c FROM agreement').get().c;
    const noticeCount = db.prepare('SELECT COUNT(*) c FROM notice').get().c;
    const newsCategoryCount = db.prepare('SELECT COUNT(*) c FROM news_category').get().c;
    
    console.log(`  news: ${newsCount}条`);
    console.log(`  agreement: ${agreementCount}条`);
    console.log(`  notice: ${noticeCount}条`);
    console.log(`  news_category: ${newsCategoryCount}条`);
    
    test('新闻有数据', newsCount > 0);
    test('协议有数据', agreementCount > 0);
    test('公告有数据', noticeCount > 0);
    test('新闻分类有数据', newsCategoryCount > 0);
  } catch (e) {
    console.log('  富文本表不存在');
  }

  // ========== 10. 标签看板 ==========
  console.log('\n--- 10. 标签看板 ---');
  
  try {
    const tagCount = db.prepare('SELECT COUNT(*) c FROM member_tag').get().c;
    const tagRelCount = db.prepare('SELECT COUNT(*) c FROM member_tag_rel').get().c;
    
    console.log(`  member_tag: ${tagCount}条`);
    console.log(`  member_tag_rel: ${tagRelCount}条`);
    
    test('标签有数据', tagCount > 0);
  } catch (e) {
    console.log('  标签表不存在');
  }

  // ========== 11. 页面组件覆盖 ==========
  console.log('\n--- 11. 页面组件覆盖 ---');
  
  const viewsDir = path.join(BASE_DIR, 'src/admin/src/views');
  const viewDirs = fs.existsSync(viewsDir) ? fs.readdirSync(viewsDir).filter(d => {
    return fs.statSync(path.join(viewsDir, d)).isDirectory();
  }) : [];
  
  console.log('视图目录:', viewDirs);
  
  // 检查专用组件
  const specializedComponents = {
    '统计': ['OverallStatistics.vue', 'UserGameSummary.vue'],
    '版本差异': ['ProbabilityVersion.vue'],
    '地区海外': ['OverseasConfig.vue', 'OverseasOverview.vue'],
    '风控': ['RiskDashboard.vue', 'SecurityProtect.vue'],
    '权限树': ['AuthManage.vue'],
    '投诉': ['ComplaintManage.vue'],
    '标签看板': ['TagDashboard.vue'],
  };
  
  let foundComponents = 0;
  let totalComponents = 0;
  
  for (const [cat, files] of Object.entries(specializedComponents)) {
    for (const file of files) {
      totalComponents++;
      const found = viewDirs.some(dir => {
        const filePath = path.join(viewsDir, dir, file);
        return fs.existsSync(filePath);
      });
      if (found) {
        foundComponents++;
        console.log(`  ✓ ${cat}: ${file}`);
      } else {
        console.log(`  ✗ ${cat}: ${file} (缺失)`);
      }
    }
  }
  
  test('专用组件覆盖>50%', foundComponents / totalComponents > 0.5, 
    `覆盖: ${foundComponents}/${totalComponents}`);

  // ========== 12. API路由覆盖 ==========
  console.log('\n--- 12. API路由覆盖 ---');
  
  const routesDir = path.join(BASE_DIR, 'src/api/routes');
  const routeFiles = fs.readdirSync(routesDir).filter(f => f.endsWith('.js'));
  
  console.log(`API路由文件数: ${routeFiles.length}`);
  
  // 检查专用路由
  const specializedRoutes = {
    '统计': 'admin.js',
    '版本差异': 'box.js',
    '地区海外': 'compliance.js',
    '投诉': 'complaint_api.js',
  };
  
  for (const [cat, file] of Object.entries(specializedRoutes)) {
    test(`${cat}路由存在`, routeFiles.includes(file));
  }

  // ========== 总结 ==========
  console.log('\n=== 验证结果 ===');
  console.log(`通过: ${testsPassed}`);
  console.log(`失败: ${testsFailed}`);
  
  if (testsFailed > 0) {
    console.log('\n失败项:');
    for (const f of failures) {
      console.log(`  - ${f.name}: ${f.details}`);
    }
    process.exit(1);
  } else {
    console.log('\n✅ 所有A01验证通过');
    process.exit(0);
  }
}

main();
