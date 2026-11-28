/**
 * LOOP-M M04：LOOP-L 逐卡 result 与 FINAL 汇总一致性（G-112）。
 *   自洽纪律：FINAL-LOOP-L.md 声称「实现遗留为零 / 全部 80 卡 leftovers: []」，
 *   则逐卡 L##-result.json 的 leftovers 必须为空；「归后续卡闭合」的项应移入 decisions（附闭合证据）；
 *   未完成的外部动作应转 external_gate，不占 leftovers。
 *   验证器行为：
 *   - 逐卡有实现遗留而总报告声明零遗留 → 拒绝（不一致）
 *   - 逐卡 leftovers 全空 + 外部闸门如实 → 通过
 *   - 人为加入遗留 → 红（双向自测，G-83）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm04-consistency-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm04-dummy.db');

const { verifyLoopResultConsistency } = require('../scripts/loop-result-consistency');

const LOOP_L_DIR = path.resolve(__dirname, '../../../../docs/reports/LOOP-L');
const FINAL = path.join(LOOP_L_DIR, 'FINAL-LOOP-L.md');

function fixtureDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'm04-loop-'));
  return d;
}

test('M04 (a) 现场核对：LOOP-L 80 卡逐卡 leftovers 与 FINAL 声明一致（修后全空）', () => {
  const r = verifyLoopResultConsistency({ dir: LOOP_L_DIR, finalMd: FINAL });
  assert.strictEqual(r.cards, 80, '80 卡 result 全在');
  assert.deepStrictEqual(r.inconsistent, [], '不一致清单为空：' + JSON.stringify(r.inconsistent));
  assert.strictEqual(r.zeroLeftoversClaimed, true, 'FINAL 声明零遗留');
  assert.strictEqual(r.nonEmptyLeftovers, 0, '逐卡非空 leftovers 数为 0');
});

test('M04 (b) 验证器拒绝：人为加入实现遗留 → 红（双向自测）', () => {
  const d = fixtureDir();
  // 拷贝最小夹具：1 张 result 带 leftovers + FINAL 声明零遗留
  fs.writeFileSync(path.join(d, 'L99-result.json'), JSON.stringify({ status: 'done', leftovers: ['某实现未完成'] }));
  fs.writeFileSync(path.join(d, 'FINAL-LOOP-L.md'), '# FINAL\n全部 80 张卡 `leftovers: []`（实现遗留为零）\n');
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL-LOOP-L.md') });
  assert.strictEqual(r.inconsistent.length, 1, '不一致被抓');
  assert.match(r.inconsistent[0], /L99/, '点名 L99');
  assert.match(r.inconsistent[0], /某实现未完成/, '遗留内容在列');
});

test('M04 (c) external_gate 不算实现遗留：卡声明 gate 项 + FINAL 零实现遗留 → 一致', () => {
  const d = fixtureDir();
  fs.writeFileSync(path.join(d, 'L98-result.json'), JSON.stringify({
    status: 'blocked-external', leftovers: [], external_gate: ['真实 SMS sandbox 待用户'],
  }));
  fs.writeFileSync(path.join(d, 'FINAL-LOOP-L.md'), '# FINAL\n全部 80 张卡 `leftovers: []`（实现遗留为零）\n');
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL-LOOP-L.md') });
  assert.deepStrictEqual(r.inconsistent, [], 'gate 项不占实现遗留');
  assert.strictEqual(r.externalGates, 1, 'gate 计数如实');
});

test('M04 (d) 修后快照：10 张点名卡的 leftovers 迁移记录核对（decisions 闭合 / external_gate 保留）', () => {
  // 修后逐卡 JSON：闭合项进 decisions，未完成外部动作进 external_gate，leftovers 清空
  const j = (n) => JSON.parse(fs.readFileSync(path.join(LOOP_L_DIR, `L${n}-result.json`), 'utf8'));
  // L49（浏览器验证归 L63，已闭合）→ decisions 有迁移注记
  const l49 = j('49');
  assert.ok((l49.decisions || []).some((s) => /L63/.test(s) || /M04 迁移/.test(s)) && l49.leftovers.length === 0, 'L49 已迁移清空');
  // L78（值班实机记录归上线时执行——外部动作）→ external_gate
  const l78 = j('78');
  assert.ok((l78.external_gate || []).length > 0 && l78.leftovers.length === 0, 'L78 转外部闸门');
});
