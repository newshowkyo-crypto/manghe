#!/usr/bin/env node
// R20 R19-07: 恢复演练和全范围台账收口
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r19-07-results.json');

function getDB(dbPath) {
  const Database = require('E:/逆向/1/src/api/node_modules/better-sqlite3');
  return new Database(dbPath, { readonly: true });
}

async function main() {
  const results = { timestamp: new Date().toISOString(), checks: [] };
  let pass = 0, fail = 0;

  // 1. 验证当前运行 DB 一致性
  const currentDbPath = path.join(EVIDENCE_DIR, 'runtime.db');
  const currentDb = getDB(currentDbPath);
  
  const integrity = currentDb.prepare('PRAGMA integrity_check').get();
  results.checks.push({
    name: 'currentDbIntegrity',
    result: integrity.integrity_check,
    passed: integrity.integrity_check === 'ok',
  });
  if (integrity.integrity_check === 'ok') pass++; else fail++;

  // 2. 验证关键表存在
  const tables = currentDb.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  const requiredTables = ['member', 'blind_box', 'blind_box_goods', 'prize_record', 'member_address', 'tower_member_progress'];
  const missingTables = requiredTables.filter(t => !tables.find(tb => tb.name === t));
  
  results.checks.push({
    name: 'requiredTables',
    totalTables: tables.length,
    missingTables,
    passed: missingTables.length === 0,
  });
  if (missingTables.length === 0) pass++; else fail++;

  // 3. 验证资产一致性（会员、订单、库存）
  const memberCount = currentDb.prepare('SELECT COUNT(*) as c FROM member').get().c;
  const prizeCount = currentDb.prepare('SELECT COUNT(*) as c FROM prize_record').get().c;
  const boxCount = currentDb.prepare('SELECT COUNT(*) as c FROM blind_box').get().c;
  const goodsCount = currentDb.prepare('SELECT COUNT(*) as c FROM blind_box_goods').get().c;
  
  results.assets = {
    memberCount,
    prizeCount,
    boxCount,
    goodsCount,
  };
  results.checks.push({
    name: 'assetCounts',
    ...results.assets,
    passed: memberCount > 0 && boxCount > 0 && goodsCount > 0,
  });
  if (memberCount > 0 && boxCount > 0 && goodsCount > 0) pass++; else fail++;

  // 4. 验证备份可恢复性（创建新备份并校验）
  const backupPath = path.join(EVIDENCE_DIR, 'recovery-test.db');
  const backupDb = new (require('E:/逆向/1/src/api/node_modules/better-sqlite3'))(backupPath);
  // better-sqlite3 backup 是源 DB 的方法，目标是目标 DB
  currentDb.backup(backupPath).then(() => {
    backupDb.close();
    
    // 校验备份
    const backupVerify = getDB(backupPath);
    const backupIntegrity = backupVerify.prepare('PRAGMA integrity_check').get();
    const backupMemberCount = backupVerify.prepare('SELECT COUNT(*) as c FROM member').get().c;
    backupVerify.close();
    
    results.checks.push({
      name: 'backupRecovery',
      integrity: backupIntegrity.integrity_check,
      memberCount: backupMemberCount,
      passed: backupIntegrity.integrity_check === 'ok' && backupMemberCount === memberCount,
    });
    if (backupIntegrity.integrity_check === 'ok' && backupMemberCount === memberCount) pass++; else fail++;
    
    // 清理备份文件
    try { fs.unlinkSync(backupPath); } catch {}
    
    // 5. 验证台账文件存在
    const ledgerFiles = [
      'before-TASKS.json',
      'before-CONDITIONS.json',
      'before-TASK_BASELINE_LOCK.json',
      'before-CHECKPOINT.md',
    ];
    const missingLedger = ledgerFiles.filter(f => !fs.existsSync(path.join(EVIDENCE_DIR, f)));
    
    results.checks.push({
      name: 'ledgerFiles',
      missing: missingLedger,
      passed: missingLedger.length === 0,
    });
    if (missingLedger.length === 0) pass++; else fail++;
    
    // 6. 验证原始条件数量
    const conditions = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, 'before-CONDITIONS.json'), 'utf8'));
    const tasks = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, 'before-TASKS.json'), 'utf8'));
    
    results.ledger = {
      conditionCount: Array.isArray(conditions) ? conditions.length : Object.keys(conditions).length,
      taskCount: Array.isArray(tasks) ? tasks.length : Object.keys(tasks).length,
    };
    results.checks.push({
      name: 'ledgerCounts',
      ...results.ledger,
      passed: results.ledger.conditionCount > 0 && results.ledger.taskCount > 0,
    });
    if (results.ledger.conditionCount > 0 && results.ledger.taskCount > 0) pass++; else fail++;
    
    currentDb.close();
    
    results.summary = { pass, fail, total: pass + fail };
    fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
    console.log(`\n=== R19-07 结果: ${pass} PASS, ${fail} FAIL ===`);
    console.log(`Evidence: ${RESULT_FILE}`);
    process.exit(fail > 0 ? 1 : 0);
  });
}

main().catch(e => { console.error(e); process.exit(1); });
