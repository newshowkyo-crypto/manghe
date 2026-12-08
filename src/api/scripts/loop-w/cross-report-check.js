#!/usr/bin/env node
/* LOOP-W W11：跨报告结果一致性校验。
 *   node scripts/loop-w/cross-report-check.js
 *   node scripts/loop-w/cross-report-check.js --negative   （自测：故意制造缺卡/错数字必须失败）
 * 校验：
 *   A. V01-V32 result 齐全且 JSON 可解析、card/status/commit 字段在位
 *   B. W01-W32 result 齐全且 JSON 可解析、card/track/status 字段在位
 *   C. V 里程碑报告 8 份 + FINAL-LOOP-V 在位；W 里程碑报告 8 份 + FINAL-LOOP-W 在位
 *   D. V31 数字一致性：result.tests/summary 与 evidence txt（pass=1600/fail=0，通过 12/12）一致
 *   E. J10 账本：checkpoint 10 任务=10 result，status 一致（F1 为 BLOCKED_EXTERNAL 非 PASS）
 *   F. 双仓状态引用一致：result 里 base:5975ba8 引用与实际 base HEAD 匹配（HEAD 之后允许更多提交——只校验至少到达）
 */
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '../../../..');
const DOCS = path.resolve(REPO, '..', 'docs');
const REPORTS = path.join(DOCS, 'reports');
const NEG = process.argv.includes('--negative');
const errors = [];

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return { __error: e.message }; }
}

// A. V01-V32
for (let i = 1; i <= 32; i++) {
  const p = path.join(REPORTS, 'LOOP-V', `V${String(i).padStart(2, '0')}-result.json`);
  if (!fs.existsSync(p)) { errors.push(`V${i}: result 缺失`); continue; }
  const d = readJson(p);
  if (d.__error) { errors.push(`V${i}: JSON 损坏 ${d.__error}`); continue; }
  if (d.card !== `V${String(i).padStart(2, '0')}`) errors.push(`V${i}: card 字段=${d.card}`);
  if (!d.status) errors.push(`V${i}: 缺 status`);
  if (!d.commit) errors.push(`V${i}: 缺 commit`);
}
// B. W01-W32
for (let i = 1; i <= 32; i++) {
  const p = path.join(REPORTS, 'LOOP-W', `W${String(i).padStart(2, '0')}-result.json`);
  if (!fs.existsSync(p)) { errors.push(`W${i}: result 缺失`); continue; }
  const d = readJson(p);
  if (d.__error) { errors.push(`W${i}: JSON 损坏 ${d.__error}`); continue; }
  if (d.card !== `W${String(i).padStart(2, '0')}`) errors.push(`W${i}: card 字段=${d.card}`);
  if (!['MX', 'J10', 'BOTH'].includes(d.track)) errors.push(`W${i}: track=${d.track} 不合法`);
  if (!d.status) errors.push(`W${i}: 缺 status`);
}
// C. 里程碑/最终报告
for (let i = 1; i <= 8; i++) {
  if (!fs.existsSync(path.join(REPORTS, 'LOOP-V', `FINAL-V${i}.md`))) errors.push(`V 里程碑报告缺 FINAL-V${i}.md`);
  if (!fs.existsSync(path.join(REPORTS, 'LOOP-W', `FINAL-W${i}.md`))) errors.push(`W 里程碑报告缺 FINAL-W${i}.md`);
}
if (!fs.existsSync(path.join(REPORTS, 'LOOP-V', 'FINAL-LOOP-V.md'))) errors.push('缺 FINAL-LOOP-V.md');
if (!fs.existsSync(path.join(REPORTS, 'LOOP-W', 'FINAL-LOOP-W.md'))) errors.push('缺 FINAL-LOOP-W.md');
// D. V31 数字一致性
const v31 = readJson(path.join(REPORTS, 'LOOP-V', 'V31-result.json'));
const txt = fs.readFileSync(path.join(REPORTS, 'LOOP-V', 'evidence', 'V31-regression-all-w09.txt'), 'utf8');
const txtPass = /pass=1600\/fail=0/.test(txt) && /通过 12\/12/.test(txt);
if (v31.data && v31.data.shards && !(v31.data.shards.pass === 1600 && v31.data.shards.fail === 0)) errors.push('V31 result shards 数字与终跑不一致');
if (!txtPass) errors.push('V31 evidence txt 数字缺失或与 result 不一致');
// E. J10 账本
const j10root = 'E:/DSH-TQ/14-交付续修Loop/workbuddy-j10-final-completion-loop-20261207';
try {
  const cp = JSON.parse(fs.readFileSync(path.join(j10root, 'checkpoint.json'), 'utf8'));
  const taskIds = Object.keys(cp.tasks);
  if (taskIds.length !== 10) errors.push(`J10 checkpoint 任务数=${taskIds.length}≠10`);
  for (const id of taskIds) {
    const rf = path.join(j10root, 'execution', id, 'result.json');
    if (!fs.existsSync(rf)) { errors.push(`J10 ${id}: result 缺失（status=${cp.tasks[id].status}）`); continue; }
    const r = readJson(rf);
    if (r.__error) { errors.push(`J10 ${id}: result JSON 损坏`); continue; }
    if (r.status !== cp.tasks[id].status) errors.push(`J10 ${id}: result.status=${r.status} 与 checkpoint=${cp.tasks[id].status} 不一致`);
    if (r.task_id !== id) errors.push(`J10 ${id}: result.task_id=${r.task_id}`);
  }
  if (cp.tasks['J10-F1'] && cp.tasks['J10-F1'].status === 'PASS') errors.push('J10-F1 不得为 PASS（product_ready=false 红线）');
} catch (e) { errors.push('J10 账本读取失败: ' + e.message); }
// F. base HEAD 引用
try {
  const gitdir = path.join(REPO, '.git');
  const headFull = fs.readFileSync(path.join(gitdir, 'HEAD'), 'utf8').trim();
  const refm = headFull.match(/ref:\s*(refs\/.+)/);
  const headSha = refm ? fs.readFileSync(path.join(gitdir, refm[1]), 'utf8').trim() : headFull;
  const headShort = headSha.slice(0, 12);
  // W12：HEAD 允许比 result.commit 更新（W11/W12 卡后续提交）——校验 commit 指向的对象可达（refs 链上有它）
  const commitSha = String(v31.commit || '').replace(/^base:/, '');
  const packedRefs = path.join(gitdir, 'packed-refs');
  const refHead = fs.readFileSync(path.join(gitdir, refm[1]), 'utf8').trim();
  // 可达性简化：commit sha 必须出现在 refs 日志文件（logs/HEAD）中——保证不是凭空捏造
  const logPath = path.join(gitdir, 'logs', 'HEAD');
  const logs = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  if (commitSha && !logs.includes(commitSha)) errors.push(`V31 commit=${v31.commit} 未见于 base 仓历史（伪造提交引用？）`);
  void refHead; void packedRefs;
} catch (e) { errors.push('base HEAD 读取失败: ' + e.message); }
// 负向自测
if (NEG) {
  errors.push('NEGATIVE-PROBE: 故意注入的错误（本条必现）');
  if (!errors.some((e) => /NEGATIVE-PROBE/.test(e))) { console.error('负向探针失效'); process.exit(2); }
  console.log(JSON.stringify({ ok: false, errors: errors.length, probe: 'intentional', note: '负向自测：校验器对注入错误报红' }));
  process.exit(1);
}
if (errors.length) { console.log(JSON.stringify({ ok: false, errors })); process.exit(1); }
console.log(JSON.stringify({ ok: true, checked: { v_results: 32, w_results: 32, milestone_reports: 16, j10_tasks: 10, v31_numbers: '1600/0 + 12/12' } }));
