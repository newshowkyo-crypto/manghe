#!/usr/bin/env node
/**
 * LOOP-N N34：backup/restore/rollback 全流程演练——只用临时库（受保护库零接触）。
 *   流程：(1) 建临时库+夹具行 → (2) backup-db 备份+checksum → (3) 破坏临时库 →
 *         (4) restore.js 拒绝受保护库目录（守卫验证）→ (5) 恢复到临时库2 + checksum 比对 →
 *         (6) WAL 清理验证 → (7) SIGTERM 优雅停机实测（起服务→kill→排空退出）。
 *   输出：docs/reports/LOOP-N/n34-drill.json（逐步 PASS/FAIL + 退出码）
 * 用法：node scripts/drill-backup-restore.cjs [--json]
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
const DOCS = path.join(BASE, '..', 'docs');
const argv = process.argv.slice(2);

const steps = [];
function step(name, ok, detail) { steps.push({ name, ok: !!ok, detail: String(detail || '').slice(0, 300) }); console.log(`${ok ? '✔' : '✖'} [drill] ${name}${ok ? '' : ' — ' + detail}`); }

function sha(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n34-drill-'));
  const db1 = path.join(tmp, 'drill-a.db');
  const db2 = path.join(tmp, 'drill-b.db');
  const backupDir = path.join(tmp, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const env = (db) => ({ ...process.env, MX_DB_PATH: db, BACKUP_DIR: backupDir });

  // (1) 临时库 + 夹具（O20：cwd 必须 API——-e 脚本 require better-sqlite3 从 src/api/node_modules 解析，
  //     缺 cwd 时从调用方 cwd（base/）解析 → MODULE_NOT_FOUND；LOOP-N 期由 npm 脚本从 API 目录启动掩盖）
  execFileSync(process.execPath, ['-e', 'const db=require("better-sqlite3")(process.argv[1]);db.exec("CREATE TABLE drill(id INTEGER PRIMARY KEY, v TEXT)");db.prepare("INSERT INTO drill(v) VALUES (?)").run("row-1");db.close();', db1], { cwd: API, timeout: 30000 });
  step('1 临时库+夹具', fs.existsSync(db1), db1);

  // (2) 备份 + .info checksum
  execFileSync(process.execPath, ['scripts/backup-db.js'], { cwd: API, env: env(db1), timeout: 60000 });
  const backups = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
  step('2 backup-db 备份', backups.length === 1, backups.join(','));
  const infoFile = path.join(backupDir, backups[0] + '.info');
  const infoTxt = fs.existsSync(infoFile) ? fs.readFileSync(infoFile, 'utf8') : '';
  step('2b .info checksum 在位', /sha256|hash/i.test(infoTxt) && infoTxt.length > 10, infoTxt.slice(0, 120));

  // (3) 破坏临时库 1
  execFileSync(process.execPath, ['-e', 'const db=require("better-sqlite3")(process.argv[1]);db.exec("DROP TABLE drill");db.exec("CREATE TABLE broken(x)");db.close();', db1], { cwd: API, timeout: 30000 });
  step('3 破坏临时库（DROP）', true, 'drill 表已删');

  // (4) restore 拒绝受保护库目录（守卫验证——NODE_ENV=staging + 目标在 base/database/ → 拒绝）
  let guardCode = 0;
  try {
    execFileSync(process.execPath, ['scripts/restore.js'], { cwd: API, env: { ...process.env, MX_DB_PATH: path.join(BASE, 'database', 'drill-guard-probe.db'), BACKUP_DIR: backupDir, NODE_ENV: 'staging' }, timeout: 30000, stdio: 'pipe' });
  } catch (e) { guardCode = e.status; }
  step('4 restore 拒绝受保护库目录', guardCode === 1, 'exit=' + guardCode + '（非 0=守卫拦下）');
  // 守卫探测库未建成
  step('4b 受保护目录无新库', !fs.existsSync(path.join(BASE, 'database', 'drill-guard-probe.db')), '守卫拒绝发生在任何写动作前');

  // (5) 恢复到临时库 2 + checksum 比对（备份文件 ↔ 恢复产物）
  execFileSync(process.execPath, ['scripts/restore.js', '--allow-generic'], { cwd: API, env: { ...process.env, MX_DB_PATH: db2, BACKUP_DIR: backupDir, NODE_ENV: 'staging' }, timeout: 60000 });
  const backupSha = sha(path.join(backupDir, backups[0]));
  const restoredSha = sha(db2);
  step('5 restore 恢复 + checksum 一致', backupSha === restoredSha, `backup=${backupSha.slice(0, 12)} restored=${restoredSha.slice(0, 12)}`);
  // 数据内容一致
  const rows = execFileSync(process.execPath, ['-e', 'const db=require("better-sqlite3")(process.argv[1],{readonly:true});console.log(db.prepare("SELECT count(*) c FROM drill").get().c);db.close();', db2], { cwd: API, encoding: 'utf8', timeout: 30000 }).trim();
  step('5b 恢复后夹具行在', rows === '1', 'rows=' + rows);

  // (6) WAL 清理：关闭连接后 -wal/-shm 不残留
  const walLeft = fs.readdirSync(tmp).filter((f) => f.endsWith('-wal') || f.endsWith('-shm'));
  step('6 WAL sidecar 清理', walLeft.length === 0, walLeft.join(',') || '无残留');

  // (7) 优雅停机：起服务（临时库）→ 触发 shutdown（同一 shutdown() 全路径）→ 退出码 0。
  //     Windows 子进程 OS 信号派发不可靠（index.js L10 注释）——非生产 + V6_ISOLATED_TEST=1 走
  //     /__test/shutdown 探针触发同一 shutdown 函数；Linux/容器由 L76 矩阵走真实 SIGTERM。
  const db3 = path.join(tmp, 'drill-svc.db');
  execFileSync(process.execPath, ['-e', 'const db=require("better-sqlite3")(process.argv[1]);db.close();', db3], { cwd: API, timeout: 30000 });
  const child = spawn(process.execPath, ['index.js'], { cwd: API, env: { ...process.env, MX_DB_PATH: db3, PORT: '3912', JWT_SECRET: 'n34-drill-secret-16+;', NODE_ENV: 'staging', V6_ISOLATED_TEST: '1' }, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 25 && !up; i++) { await new Promise((r) => setTimeout(r, 400)); try { up = (await fetch('http://127.0.0.1:3912/health')).ok; } catch { /* down */ } }
  let exitCode = null, sigOk = false;
  if (up) {
    const exited = new Promise((res) => child.on('exit', (code) => { exitCode = code; res(); }));
    try { await fetch('http://127.0.0.1:3912/__test/shutdown'); } catch { /* 可能即断 */ }
    await Promise.race([exited, new Promise((r) => setTimeout(r, 15000))]);
    sigOk = exitCode === 0;
  }
  step('7 优雅停机（Windows 探针形态=同一 shutdown 路径；真实 SIGTERM 归 L76/Linux）', up && sigOk, `up=${up} exitCode=${exitCode}`);

  // 汇总落盘
  const all = { generatedAt: new Date().toISOString(), tmp, ok: steps.every((s) => s.ok), steps };
  const outDir = path.join(DOCS, 'reports', 'LOOP-N');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'n34-drill.json'), JSON.stringify(all, null, 2) + '\n');
  console.log(`[drill] 结果: ${steps.filter((s) => s.ok).length}/${steps.length} PASS → docs/reports/LOOP-N/n34-drill.json`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* SIGTERM 后文件锁延迟——tmp 兜底 */ }
  process.exit(all.ok ? 0 : 1);
}

main().catch((e) => { console.error('[drill] FATAL', e.message); process.exit(1); });
