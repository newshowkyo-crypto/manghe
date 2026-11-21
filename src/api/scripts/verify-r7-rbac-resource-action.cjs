const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R7 RBAC资源→动作配对验证
 *
 * 验证parseRules保留资源与动作配对，避免并集导致的权限泄露
 * 用法：node scripts/verify-r7-rbac-resource-action.cjs
 */
const { parseRules } = require('../middleware/admin-auth');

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

console.log('=== R7 RBAC资源→动作配对验证 ===\n');

// 1. 基本解析测试
console.log('--- 基本解析测试 ---');

const test1 = parseRules(['member.list', 'order.create']);
check('member.list解析', test1.resources.member && test1.resources.member.has('list'));
check('order.create解析(映射为blind_box_order)', test1.resources.blind_box_order && test1.resources.blind_box_order.has('create'));
check('member.create不存在', !test1.resources.member || !test1.resources.member.has('create'));
check('order.list不存在', !test1.resources.blind_box_order || !test1.resources.blind_box_order.has('list'));

// 2. 并集问题验证
console.log('\n--- 并集问题验证 ---');

const test2 = parseRules(['member.list', 'order.create']);
// 旧实现会返回 tables: [member, order], operations: [list, create]
// 新实现应该保留配对
const hasMemberCreate = test2.resources.member && test2.resources.member.has('create');
const hasOrderList = test2.resources.blind_box_order && test2.resources.blind_box_order.has('list');
check('member.create被正确拒绝', !hasMemberCreate);
check('order.list被正确拒绝', !hasOrderList);

// 3. 通配符测试
console.log('\n--- 通配符测试 ---');

const test3 = parseRules(['member.*']);
check('member.*包含list', test3.resources.member && test3.resources.member.has('list'));
check('member.*包含create', test3.resources.member && test3.resources.member.has('create'));
check('member.*包含delete', test3.resources.member && test3.resources.member.has('delete'));
check('member.*不包含其他表', !test3.resources.order);

// 4. 全通配符测试
console.log('\n--- 全通配符测试 ---');

const test4 = parseRules(['*']);
check('*设置allResources', test4.allResources === true);
check('*设置allActions', test4.allActions === true);

// 5. 默认只读测试
console.log('\n--- 默认只读测试 ---');

const test5 = parseRules(['member']);
check('member默认包含list', test5.resources.member && test5.resources.member.has('list'));
check('member默认包含detail', test5.resources.member && test5.resources.member.has('detail'));
check('member默认不包含create', !test5.resources.member || !test5.resources.member.has('create'));

// 6. 跨表组合测试
console.log('\n--- 跨表组合测试 ---');

const test6 = parseRules(['member.list', 'order.create', 'blind_box.update']);
check('member.list存在', test6.resources.member && test6.resources.member.has('list'));
check('order.create存在(映射为blind_box_order)', test6.resources.blind_box_order && test6.resources.blind_box_order.has('create'));
check('blind_box.update存在', test6.resources.blind_box && test6.resources.blind_box.has('update'));
check('member.create不存在', !test6.resources.member || !test6.resources.member.has('create'));
check('order.list不存在', !test6.resources.blind_box_order || !test6.resources.blind_box_order.has('list'));
check('blind_box.list不存在', !test6.resources.blind_box || !test6.resources.blind_box.has('list'));

// 7. 兼容旧接口测试
console.log('\n--- 兼容旧接口测试 ---');

const test7 = parseRules(['member.list', 'order.create']);
check('tables包含member', test7.tables.includes('member'));
check('tables包含blind_box_order', test7.tables.includes('blind_box_order'));
check('operations包含list', test7.operations.includes('list'));
check('operations包含create', test7.operations.includes('create'));

// 8. 表名映射测试
console.log('\n--- 表名映射测试 ---');

const test8 = parseRules(['box.list']);
check('box映射为blind_box', test8.resources.blind_box && test8.resources.blind_box.has('list'));
check('box不作为独立表', !test8.resources.box);

// 9. 操作映射测试
console.log('\n--- 操作映射测试 ---');

const test9 = parseRules(['member.index']);
check('index映射为list', test9.resources.member && test9.resources.member.has('list'));
check('index不作为独立操作', !test9.resources.member.has('index'));

// 10. 实际场景验证
console.log('\n--- 实际场景验证 ---');

// 运营管理员：member.list, member.detail, order.list, order.detail, blind_box.list, blind_box.detail
const operatorRules = parseRules(['member.list', 'member.detail', 'order.list', 'order.detail', 'blind_box.list', 'blind_box.detail']);
check('运营可member.list', operatorRules.resources.member && operatorRules.resources.member.has('list'));
check('运营可member.detail', operatorRules.resources.member && operatorRules.resources.member.has('detail'));
check('运营不可member.create', !operatorRules.resources.member || !operatorRules.resources.member.has('create'));
check('运营不可member.delete', !operatorRules.resources.member || !operatorRules.resources.member.has('delete'));

// 财务管理员：order.list, order.detail, withdrawal.list, withdrawal.detail
const financeRules = parseRules(['order.list', 'order.detail', 'withdrawal.list', 'withdrawal.detail']);
check('财务可order.list(映射为blind_box_order)', financeRules.resources.blind_box_order && financeRules.resources.blind_box_order.has('list'));
check('财务可withdrawal.list', financeRules.resources.withdrawal && financeRules.resources.withdrawal.has('list'));
check('财务不可order.create', !financeRules.resources.blind_box_order || !financeRules.resources.blind_box_order.has('create'));
check('财务不可member.list', !financeRules.resources.member);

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
  console.log('\n✅ 所有RBAC资源→动作配对验证通过');
  process.exit(0);
}
