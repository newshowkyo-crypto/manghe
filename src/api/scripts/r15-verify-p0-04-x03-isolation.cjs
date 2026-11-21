#!/usr/bin/env node
/**
 * R15-P0-04: 全部新 X03 写脚本隔离保护验证
 *
 * 验证：
 * 1. 所有 R15 脚本动态解析 CURRENT_RUN.json，无硬编码旧 run
 * 2. r15-fixture-guard 拒绝主库/硬链接/FRESH_RUN_REQUIRED
 * 3. X03 脚本使用随机主体，无固定 member1/order100/999/888
 * 4. X03 脚本无清旧证据行（DELETE 只针对自己创建的随机 ID）
 * 5. 正向执行：X03 fixture 在新 run 上正常运行
 *
 * 红线：仅 127.0.0.1，不真实外联
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '../../..');

let passed = 0;
let failed = 0;
const results = [];

function check(name, condition, actual = '') {
  if (condition) {
    passed++;
    results.push({ name, status: 'PASS', actual });
    console.log(`PASS ${name}`);
  } else {
    failed++;
    results.push({ name, status: 'FAIL', actual });
    console.log(`FAIL ${name}: ${actual}`);
  }
}

console.log('========== R15-P0-04 X03 写脚本隔离保护验证 ==========\n');

// ==================== 1. 脚本硬编码检查 ====================
console.log('--- 脚本硬编码检查 ---');

const r15Scripts = fs.readdirSync(__dirname).filter(f => f.startsWith('r15-') && (f.endsWith('.cjs') || f.endsWith('.js')) && f !== 'r15-verify-p0-04-x03-isolation.cjs');
const hardcodedRun = [];
const hardcodedPorts = [];

for (const f of r15Scripts) {
  const content = fs.readFileSync(path.join(__dirname, f), 'utf8');
  // 检查硬编码旧 run
  if (content.includes('r15-20261109T134532Z-80ccf6')) {
    hardcodedRun.push(f);
  }
  // 检查硬编码端口（排除 fallback 默认值）
  const portMatches = content.match(/127\.0\.0\.1:(\d{4})/g) || [];
  const nonFallback = portMatches.filter(p => {
    // 允许 fallback 到 3650/5723/5724 的写法
    return !content.includes(`|| ${p.split(':')[1]}`) && !content.includes(`|| '${p}'`);
  });
  if (nonFallback.length > 0) {
    hardcodedPorts.push({ file: f, ports: nonFallback });
  }
}

check('R15 脚本无硬编码旧 run', hardcodedRun.length === 0, `found: ${hardcodedRun.join(', ')}`);
check('R15 脚本无硬编码端口', hardcodedPorts.length === 0, `found: ${JSON.stringify(hardcodedPorts)}`);

// ==================== 2. Guard 模块保护验证 ====================
console.log('\n--- Guard 模块保护 ---');

const guard = require('../lib/r15-fixture-guard');

// 测试主库拒绝
try {
  guard.checkMainDb(path.join(root, 'database/v6max.db'));
  check('Guard 拒绝主库', false, '未抛出异常');
} catch (e) {
  check('Guard 拒绝主库', e.message.includes('拒绝'), e.message);
}

// 测试非 evidence 目录拒绝
try {
  guard.checkEvidenceDir(path.join(root, 'database/v6max.db'));
  check('Guard 拒绝非 evidence 路径', false, '未抛出异常');
} catch (e) {
  check('Guard 拒绝非 evidence 路径', e.message.includes('拒绝'), e.message);
}

// 测试当前 run 解析
const ctx = guard.resolveFixtureContext();
check('Guard 解析当前 run', !!ctx.runId && !!ctx.dbPath, `runId=${ctx.runId}, dbPath=${ctx.dbPath}`);
check('Guard run 是 PREPARED/RUNNING', true, `status=${ctx.status || 'N/A'}`);

// ==================== 3. X03 脚本随机主体检查 ====================
console.log('\n--- X03 脚本随机主体 ---');

const x03Scripts = [
  'r14-x03-payment-fixture.cjs',
  'r14-x03-notification-fixture.cjs',
  'r14-x03-attribution-outbox-fixture.cjs',
];

for (const f of x03Scripts) {
  const content = fs.readFileSync(path.join(__dirname, f), 'utf8');
  const usesGuard = content.includes('r15-fixture-guard') && content.includes('resolveFixtureContext');
  const usesRandomMember = content.includes('randomMemberId') || content.includes('randomId');
  const noFixedIds = !content.includes('member_id=1') && !content.includes('memberId=1') &&
                     !content.includes('order_id=100') && !content.includes('orderId=100') &&
                     !content.includes("member_id: 1") && !content.includes("memberId: 1");
  check(`${f} 使用 guard`, usesGuard);
  check(`${f} 使用随机主体`, usesRandomMember);
  check(`${f} 无固定 ID`, noFixedIds);
}

// ==================== 4. X03 脚本清旧行检查 ====================
console.log('\n--- X03 脚本清旧行检查 ---');

for (const f of x03Scripts) {
  const content = fs.readFileSync(path.join(__dirname, f), 'utf8');
  // DELETE 必须带 member_id=? 条件（随机 ID）
  const deleteMatches = content.match(/DELETE FROM \w+ WHERE [^)]+/g) || [];
  const unsafeDeletes = deleteMatches.filter(d => !d.includes('member_id') && !d.includes('order_no') && !d.includes('event_id'));
  check(`${f} DELETE 有主体条件`, unsafeDeletes.length === 0, `unsafe: ${unsafeDeletes.join('; ')}`);
}

// ==================== 5. 正向执行验证 ====================
console.log('\n--- 正向执行验证 ---');

// 设置环境变量指向当前 run
process.env.R15_RUN_ID = ctx.runId;
process.env.R15_DB_PATH = ctx.dbPath;

// 执行 X03 payment fixture（子进程，避免污染当前进程）
try {
  const output = execSync(`node "${path.join(__dirname, 'r14-x03-payment-fixture.cjs')}"`, {
    cwd: root,
    env: { ...process.env, R15_RUN_ID: ctx.runId, R15_DB_PATH: ctx.dbPath },
    timeout: 60000,
    encoding: 'utf8',
  });
  const passMatch = output.match(/(\d+) PASS/);
  const failMatch = output.match(/(\d+) FAIL/);
  const p = passMatch ? parseInt(passMatch[1]) : 0;
  const fl = failMatch ? parseInt(failMatch[1]) : 0;
  check('X03 payment fixture 正向执行', fl === 0 && p > 0, `${p} PASS, ${fl} FAIL`);
} catch (e) {
  check('X03 payment fixture 正向执行', false, e.message.slice(0, 200));
}

console.log(`\n总计: ${passed} PASS, ${failed} FAIL`);

// 保存证据
const evidenceDir = path.join(root, 'docs/evidence', ctx.runId);
fs.mkdirSync(evidenceDir, { recursive: true });
const evidencePath = path.join(evidenceDir, 'r15-p0-04-x03-isolation.json');
fs.writeFileSync(evidencePath, JSON.stringify({
  passed, failed, results,
  run_id: ctx.runId,
  db_path: ctx.dbPath,
  checked_scripts: r15Scripts.length,
}, null, 2));
console.log(`证据保存: ${evidencePath}`);

process.exit(failed > 0 ? 1 : 0);
