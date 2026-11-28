// LOOP-N N04：逐卡 result 与 FINAL 强一致——loop-result-consistency 修复行为测试。
// 卡面：修复对 LOOP-N/LOOP-M 的识别，正确识别表格或机器标记中的零遗留声明；
//       非空 leftovers + 零遗留声明必须失败，非空 external_gate 必须允许，M/L/N 前缀均覆盖。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = 'n04-consistency-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'n04-dummy.db');

const { verifyLoopResultConsistency } = require('../scripts/loop-result-consistency');

const API = path.resolve(__dirname, '..');
const DOCS = path.resolve(API, '..', '..', '..', 'docs');

/** 组夹具目录：若干 result + 一个 FINAL.md */
function makeFixture(files, finalText) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'n04-cons-'));
  for (const [name, obj] of Object.entries(files)) {
    fs.writeFileSync(path.join(d, name), typeof obj === 'string' ? obj : JSON.stringify(obj));
  }
  fs.writeFileSync(path.join(d, 'FINAL.md'), finalText);
  return d;
}

test('N04 (a) N 前缀识别：N##-result.json 被收集（三前缀正则 [LMN]）', () => {
  const d = makeFixture(
    { 'N01-result.json': { status: 'done', commit: 'x', leftovers: [] }, 'N02-result.json': { status: 'done', commit: 'x', leftovers: [] } },
    '# FINAL\n无零遗留声明',
  );
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL.md') });
  assert.strictEqual(r.cards, 2, 'N 前缀收集（实际 ' + r.cards + '）');
});

test('N04 (b) M/L/N 三前缀混合收集', () => {
  const d = makeFixture(
    {
      'M01-result.json': { leftovers: [] }, 'L01-result.json': { leftovers: [] },
      'N01-result.json': { leftovers: [] }, 'X99-result.json': { leftovers: [] },
    },
    '# FINAL',
  );
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL.md') });
  assert.strictEqual(r.cards, 3, '只收 M/L/N（实际 ' + r.cards + '）');
});

test('N04 (c) 表格零遗留声明被识别：反引号/无反引号/markdown 表格/加粗四种形态', () => {
  const cases = [
    '全部 40 张卡 `leftovers: []`（实现遗留为零）',           // 旧反引号形态
    '| 实现遗留 | ✅ 全部卡 leftovers=[] | 逐卡 result |',      // M33 FINAL 表格形态（修复前漏检）
    '**leftovers 为零**：40/40',                              // 加粗
    '实现遗留为零',                                           // 中文短语
    '逐卡 leftovers 全部为空（40/40）',                        // 无反引号全空
  ];
  for (const text of cases) {
    const d = makeFixture({ 'M01-result.json': { leftovers: ['x'] } }, '# FINAL\n' + text);
    const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL.md') });
    assert.ok(r.zeroLeftoversClaimed, '识别零遗留声明: ' + text.slice(0, 30));
    assert.strictEqual(r.inconsistent.length, 1, '表格声明 + 非空 leftovers 必须失败: ' + text.slice(0, 30));
  }
});

test('N04 (d) 非空 external_gate 允许：gate 不触发 inconsistent', () => {
  const d = makeFixture(
    { 'N01-result.json': { status: 'blocked-external', leftovers: [], external_gate: ['官方字段未核对'] } },
    '# FINAL\n无声明',
  );
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL.md') });
  assert.strictEqual(r.inconsistent.length, 0, 'gate 不是遗留');
  assert.strictEqual(r.externalGates, 1);
});

test('N04 (e) 双向自测：非空 leftovers + 零遗留声明 → inconsistent 非空且点名（G-83）', () => {
  const d = makeFixture(
    { 'N33-result.json': { leftovers: ['假遗留 A'] }, 'N34-result.json': { leftovers: [] } },
    '# FINAL\n| 实现遗留 | ✅ 全部卡 leftovers=[] |',
  );
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL.md') });
  assert.strictEqual(r.inconsistent.length, 1);
  assert.ok(r.inconsistent[0].includes('N33'), '点名 N33');
});

test('N04 (f) M33 现场三方一致：M33-result leftovers 已闭合（N03）+ FINAL-LOOP-M 零遗留声明成立 + 验证器 inconsistent=0', () => {
  const m33Path = path.join(DOCS, 'reports', 'LOOP-M', 'M33-result.json');
  if (!fs.existsSync(m33Path)) return t.skip();
  const m33 = JSON.parse(fs.readFileSync(m33Path, 'utf8'));
  assert.deepStrictEqual(m33.leftovers, [], 'M33 leftovers 已清空（N03 闭合 /myOrders）');
  const r = verifyLoopResultConsistency({
    dir: path.join(DOCS, 'reports', 'LOOP-M'),
    finalMd: path.join(DOCS, 'reports', 'LOOP-M', 'FINAL-LOOP-M.md'),
  });
  assert.strictEqual(r.inconsistent.length, 0, 'LOOP-M 域一致：' + r.inconsistent.join('; '));
  assert.ok(r.cards >= 40, 'LOOP-M 40 卡');
});

test('N04 (g) FINAL 观察项与逐卡一致：FINAL-LOOP-M 的 /myOrders 观察项已标闭合（N03），不再是无标注的开放项', () => {
  const finalText = fs.readFileSync(path.join(DOCS, 'reports', 'LOOP-M', 'FINAL-LOOP-M.md'), 'utf8');
  const cleaned = finalText.replace(/<!--[\s\S]*?-->/g, '');
  // 观察项若提 /myOrders，必须带闭合标注（删除线 + 已闭合 + 指向 N03 证据）；裸的开放观察语句不允许
  const lines = cleaned.split('\n').filter((l) => /myOrders/.test(l));
  for (const l of lines) {
    const isClosed = /~~.*~~/.test(l) && /已闭合/.test(l) && /LOOP-N N03|n03/.test(l);
    assert.ok(isClosed, 'myOrders 观察项必须带闭合标注：' + l.slice(0, 60));
  }
  assert.ok(lines.length >= 1, 'FINAL 保留闭合记录（可追溯）');
});
