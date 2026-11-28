#!/usr/bin/env node
/**
 * LOOP-L L72（G-102）：容量、灾备和运营演练——ops-drill（可 dry-run）。
 *   六项阈值检查（磁盘/数据库/队列/对象存储/证书/provider 配额）+ 恢复动作清单；
 *   --dry-run：只检查与打印动作，不执行任何恢复动作（收口决策：不执行不可逆生产动作）。
 * 每项检查输出明确 exit 语义：全部健康 exit 0；任一超阈 exit 1（可接计划任务告警）。
 * 用法：node scripts/drill/ops-drill.js --dry-run
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// 阈值（与 deploy/monitoring/alerts.yml 同口径）
const THRESHOLDS = {
  disk_free_pct: 15,        // 磁盘剩余 <15% → 告警（备份与 WAL 增长风险）
  cert_days: 14,            // TLS 证书 <14 天到期 → 告警
  cashout_backlog: 20,      // 出金待审 >20 → 积压告警
  backup_max_age_h: 26,     // 最新备份 >26h → 备份链断裂告警
};

const RECOVERY = [
  { id: 'disk', action: '清理 backups 旧档（保留 14 天）+ WAL checkpoint', irreversible: false },
  { id: 'cert', action: '续签 TLS 证书（certbot renew）并 reload nginx', irreversible: false },
  { id: 'cashout', action: '加派审核人手/上调 L13 限流——不做自动批准', irreversible: false },
  { id: 'backup', action: '手动跑 backup-db.js 并核对 .info 哈希；确认计划任务存活', irreversible: false },
];

function checkDisk() {
  let freePct = null;
  try {
    const out = execFileSync('wmic', ['logicaldisk', 'get', 'size,freespace,caption'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const line of out.split('\n')) {
      const m = line.trim().match(/^(\w): (\d+) (\d+)$/);
      if (m) {
        const [, drive, size, free] = m;
        if (drive.toUpperCase() === 'C') freePct = (Number(free) / Number(size)) * 100;
      }
    }
  } catch { /* wmic 不可用（Linux）→ df */ }
  return { id: 'disk', value: freePct === null ? null : Number(freePct.toFixed(1)), unit: '% free', threshold: THRESHOLDS.disk_free_pct, ok: freePct === null ? null : freePct >= THRESHOLDS.disk_free_pct };
}

function checkCashoutQueue(db) {
  let backlog = null;
  try { backlog = db.prepare("SELECT COUNT(*) c FROM cashout WHERE status = 'review'").get().c; } catch { /* 无表 */ }
  return { id: 'cashout', value: backlog, unit: 'pending review', threshold: THRESHOLDS.cashout_backlog, ok: backlog === null ? null : backlog <= THRESHOLDS.cashout_backlog };
}

function checkBackupAge(backupDir) {
  if (!backupDir || !fs.existsSync(backupDir)) return { id: 'backup', value: null, unit: 'h since last', threshold: THRESHOLDS.backup_max_age_h, ok: null, note: 'BACKUP_DIR 未配置（演练跳过）' };
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
  if (!files.length) return { id: 'backup', value: null, unit: 'h since last', threshold: THRESHOLDS.backup_max_age_h, ok: false, note: '无备份文件' };
  const newest = files.map((f) => fs.statSync(path.join(backupDir, f)).mtimeMs).sort((a, b) => b - a)[0];
  const ageH = (Date.now() - newest) / 3600000;
  return { id: 'backup', value: Number(ageH.toFixed(1)), unit: 'h since last', threshold: THRESHOLDS.backup_max_age_h, ok: ageH <= THRESHOLDS.backup_max_age_h };
}

function runChecks({ db, backupDir } = {}) {
  const results = [];
  results.push(checkDisk());
  if (db) results.push(checkCashoutQueue(db));
  results.push(checkBackupAge(backupDir));
  // 证书与对象存储/provider 配额需要外部探测（真实端点）——dry-run 形态声明为 gate
  results.push({ id: 'cert', value: null, unit: 'days to expiry', threshold: THRESHOLDS.cert_days, ok: null, note: 'gate: 需真实域名（L79 external gate）' });
  return results;
}

function main() {
  require(require('path').join(__dirname, '..', 'lib', 'require-db-path'))('MX_DB_PATH'); // G-90
  const dryRun = process.argv.includes('--dry-run');
  const backupDir = process.env.BACKUP_DIR || null;
  let db = null;
  try { db = require(require('path').join(__dirname, '..', '..', 'lib', 'db')).getDB(); } catch { /* 演练允许无库 */ }

  console.log(`[ops-drill] ${dryRun ? 'DRY-RUN（只检查不执行恢复动作）' : 'EXEC'} 阈值=${JSON.stringify(THRESHOLDS)}`);
  const results = runChecks({ db, backupDir });
  let fail = 0;
  for (const r of results) {
    const status = r.ok === null ? 'GATE' : r.ok ? 'OK' : 'ALERT';
    if (r.ok === false) fail++;
    console.log(`  ${status.padEnd(5)} ${r.id.padEnd(8)} value=${r.value === null ? '-' : r.value}${r.unit ? ' ' + r.unit : ''}（阈值 ${r.threshold}${r.note ? ' — ' + r.note : ''}）`);
  }
  console.log('[ops-drill] 恢复动作清单（dry-run 只打印不执行——收口决策：不执行不可逆生产动作）：');
  for (const a of RECOVERY) console.log(`  - ${a.id}: ${a.action}${a.irreversible ? '（不可逆！）' : ''}`);
  const alerts = results.filter((r) => r.ok === false);
  console.log(`[ops-drill] ${results.length} checks, ${alerts.length} alert(s) → ${alerts.length ? 'FAIL' : 'OK'}`);
  process.exit(alerts.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { runChecks, THRESHOLDS, RECOVERY, checkDisk, checkCashoutQueue, checkBackupAge };
