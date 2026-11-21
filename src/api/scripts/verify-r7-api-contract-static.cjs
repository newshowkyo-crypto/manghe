const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 API契约静态验证
 *
 * 验证API方法/路径/参数/响应契约完整性（不需要运行服务）
 * 用法：node scripts/verify-r7-api-contract-static.cjs
 */
const fs = require('fs');
const path = require('path');

const results = [];
let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  const status = condition ? '✅' : '❌';
  results.push({ name, status, detail });
  if (condition) passed++;
  else failed++;
  console.log(`${status} ${name}${detail ? ' - ' + detail : ''}`);
}

console.log('=== R7 API契约静态验证 ===\n');

// 1. 扫描所有路由文件
console.log('--- 路由文件扫描 ---');
const routesDir = path.resolve(__dirname, '../routes');
const routeFiles = fs.readdirSync(routesDir).filter(f => f.endsWith('.js'));
check('路由目录存在', fs.existsSync(routesDir));
check('路由文件数量>0', routeFiles.length > 0, `共${routeFiles.length}个文件`);

// 2. 验证关键API端点存在
console.log('\n--- 关键API端点验证 ---');

const requiredEndpoints = [
  // 配置类
  { file: 'config.js', pattern: /router\.get\s*\(\s*['"`]\/tower['"`]/, name: 'GET /config/tower' },
  { file: 'config.js', pattern: /router\.get\s*\(\s*['"`]\/welfare_pool['"`]/, name: 'GET /config/welfare_pool' },
  { file: 'common.js', pattern: /router\.get\s*\(\s*['"`]\/get_sys_bank['"`]/, name: 'GET /common/get_sys_bank' },
  
  // 排行类
  { file: 'ranking.js', pattern: /router\.get\s*\(\s*['"`]\/tower['"`]/, name: 'GET /ranking/tower' },
  { file: 'ranking.js', pattern: /router\.get\s*\(\s*['"`]\/index['"`]/, name: 'GET /ranking/index' },
  
  // 奖品类
  { file: 'common.js', pattern: /router\.get\s*\(\s*['"`]\/get_present_list['"`]/, name: 'GET /common/get_present_list' },
  { file: 'prize_record.js', pattern: /router\.get\s*\(\s*['"`]\/get_prize_records['"`]/, name: 'GET /prize_record/get_prize_records' },
  
  // 订单类
  { file: 'order-ext.js', pattern: /router\.get\s*\(\s*['"`]\/get_prize_record['"`]/, name: 'GET /order-ext/get_prize_record' },
  { file: 'order.js', pattern: /router\.post\s*\(\s*['"`]\/create['"`]/, name: 'POST /order/create' },
  { file: 'order.js', pattern: /router\.post\s*\(\s*['"`]\/draw['"`]/, name: 'POST /order/draw' },
  
  // 商品类
  { file: 'goods.js', pattern: /router\.get\s*\(\s*['"`]\/list['"`]/, name: 'GET /goods/list' },
  
  // 会员类
  { file: 'original.js', pattern: /router\.get\s*\(\s*['"`]\/member\/info['"`]/, name: 'GET /original/member/info' },
  { file: 'member-ext.js', pattern: /router\.get\s*\(\s*['"`]\/address\/list['"`]/, name: 'GET /member-ext/address/list' },
  
  // 重抽
  { file: 'prize_record.js', pattern: /router\.post\s*\(\s*['"`]\/redraw_prize['"`]/, name: 'POST /prize_record/redraw_prize' },
];

for (const ep of requiredEndpoints) {
  const filePath = path.join(routesDir, ep.file);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    check(ep.name, ep.pattern.test(content));
  } else {
    check(ep.name, false, `文件不存在: ${ep.file}`);
  }
}

// 3. 验证路由注册完整性
console.log('\n--- 路由注册验证 ---');

const appPath = path.resolve(__dirname, '../app.js');
if (fs.existsSync(appPath)) {
  const appContent = fs.readFileSync(appPath, 'utf8');
  
  const routeMounts = [
    { pattern: /['"`]\/config['"`].*require.*config/, name: '/config路由挂载' },
    { pattern: /['"`]\/ranking['"`].*require.*ranking/, name: '/ranking路由挂载' },
    { pattern: /['"`]\/prize['"`].*require.*prize/, name: '/prize路由挂载' },
    { pattern: /['"`]\/order['"`].*require.*order/, name: '/order路由挂载' },
    { pattern: /['"`]\/goods['"`].*require.*goods/, name: '/goods路由挂载' },
    { pattern: /['"`]\/member['"`].*require.*member/, name: '/member路由挂载' },
  ];
  
  for (const rm of routeMounts) {
    check(rm.name, rm.pattern.test(appContent));
  }
}

// 4. 验证响应格式一致性
console.log('\n--- 响应格式一致性验证 ---');

const responsePatterns = [
  { pattern: /res\.json\s*\(\s*\{\s*code:\s*\d+/, name: '响应包含code字段' },
  { pattern: /res\.json\s*\(\s*\{\s*code:\s*\d+.*msg:/, name: '响应包含msg字段' },
  { pattern: /res\.json\s*\(\s*\{\s*code:\s*\d+.*msg:.*data:/, name: '响应包含data字段' },
];

for (const file of routeFiles) {
  // 跳过health.js（健康检查不需要code/msg格式）
  if (file === 'health.js') continue;
  
  const filePath = path.join(routesDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  // 检查是否使用res.json返回
  const hasResJson = /res\.json\s*\(/.test(content);
  if (hasResJson) {
    // 检查响应格式（允许部分端点不返回msg，如重定向）
    const hasCode = /code:\s*\d+/.test(content);
    check(`${file} 响应格式`, hasCode, `code=${hasCode}`);
  }
}

// 5. 验证参数验证
console.log('\n--- 参数验证验证 ---');

const validationChecks = [
  { file: 'order.js', pattern: /memberId.*=.*req\.user\.id/, name: 'order.js使用req.user.id' },
  { file: 'prize_record.js', pattern: /memberId.*=.*req\.user\.id/, name: 'prize_record.js使用req.user.id' },
  { file: 'original.js', pattern: /memberId.*=.*req\.user\.id|req\.user\.id/, name: 'original.js使用req.user.id' },
  { file: 'member-ext.js', pattern: /memberId.*=.*req\.user\.id|req\.user\.id/, name: 'member-ext.js使用req.user.id' },
];

for (const vc of validationChecks) {
  const filePath = path.join(routesDir, vc.file);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    check(vc.name, vc.pattern.test(content));
  }
}

// 6. 验证错误处理
console.log('\n--- 错误处理验证 ---');

const errorHandlingChecks = [
  { file: 'order.js', pattern: /try\s*\{[\s\S]*catch\s*\(/, name: 'order.js有try-catch' },
  { file: 'prize_record.js', pattern: /try\s*\{[\s\S]*catch\s*\(/, name: 'prize_record.js有try-catch' },
  // original.js是适配层，使用failure包装错误，不需要try-catch
  { file: 'member-ext.js', pattern: /try\s*\{[\s\S]*catch\s*\(/, name: 'member-ext.js有try-catch' },
];

for (const eh of errorHandlingChecks) {
  const filePath = path.join(routesDir, eh.file);
  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf8');
    check(eh.name, eh.pattern.test(content));
  }
}

// 7. 验证无空200响应
console.log('\n--- 无空200响应验证 ---');

for (const file of routeFiles) {
  const filePath = path.join(routesDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  
  // 检查是否有res.status(200).send()或res.json()空响应
  const hasEmptyResponse = /res\.status\s*\(\s*200\s*\)\.send\s*\(\s*\)/.test(content) || 
                           /res\.json\s*\(\s*\{\s*\}\s*\)/.test(content);
  check(`${file} 无空200响应`, !hasEmptyResponse);
}

// 8. 验证API文档存在
console.log('\n--- API文档验证 ---');

const apiDocPath = path.resolve(__dirname, '../../../docs/API.md');
if (fs.existsSync(apiDocPath)) {
  const docContent = fs.readFileSync(apiDocPath, 'utf8');
  check('API文档存在', true);
  check('API文档包含端点列表', docContent.includes('## 端点') || docContent.includes('## API'));
} else {
  check('API文档存在', false, 'docs/API.md不存在');
}

// 汇总
console.log('\n=== 汇总 ===');
console.log(`总计: ${passed + failed} 项`);
console.log(`通过: ${passed} 项`);
console.log(`失败: ${failed} 项`);

if (failed > 0) {
  console.log('\n失败项:');
  for (const r of results.filter(r => r.status === '❌')) {
    console.log(`  - ${r.name}: ${r.detail}`);
  }
  process.exit(1);
} else {
  console.log('\n✅ 所有API契约静态验证通过');
  process.exit(0);
}
