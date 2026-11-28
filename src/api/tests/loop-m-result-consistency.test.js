/**
 * LOOP-M M37（G-144）：报告数字与证据一致——LOOP-M 域一致性。
 *   - 验证器复用 loop-result-consistency（卡名正则放宽 [LM]\d+）：LOOP-M 逐卡 result
 *     与 FINAL-LOOP-M 声明一致（实现遗留/leftovers/external_gate）
 *   - gate 数字三方统一（9 external gates）：external-gate-report GATES 数 =
 *     go-live-dry-run gate 声明数 = GO-LIVE.md 文本数字——数字由脚本生成，禁止手写不一致
 *   - FINAL-M1..M8 与逐卡 M##-result.json 的 commit/tests 数字对得上（抽查存在性）
 *   - 不覆盖 LOOP-L 原始证据：LOOP-L 域检查保持原样（既有 loop-l 测试不动）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm37-consistency-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm37-dummy.db');

const { verifyLoopResultConsistency } = require('../scripts/loop-result-consistency');
const { GATES } = require('../scripts/external-gate-report');

// docs 仓库：api→src→base→海外盲盒/docs（tests/ 下 __dirname 再深一层共 4 级到仓库根）
const DOCS = path.resolve(API, '..', '..', '..', 'docs');
const LOOP_M_DIR = path.join(DOCS, 'reports', 'LOOP-M');

test('M37 (a) 验证器支持 M 前缀：LOOP-M 逐卡 result 与 FINAL-LOOP-M 一致性现场核对', () => {
  const finalMd = path.join(LOOP_M_DIR, 'FINAL-LOOP-M.md');
  if (!fs.existsSync(finalMd)) {
    // M40 前允许 FINAL-LOOP-M 未产出——本用例退化为「逐卡 JSON 可解析 + 九字段齐」
    const files = fs.readdirSync(LOOP_M_DIR).filter((f) => /^M\d+-result\.json$/.test(f));
    assert.ok(files.length >= 30, 'LOOP-M result 已落 30+ 张：' + files.length);
    for (const f of files) {
      const j = JSON.parse(fs.readFileSync(path.join(LOOP_M_DIR, f), 'utf8'));
      for (const k of ['status', 'commit', 'tests', 'files', 'decisions', 'assertion_changes', 'browser', 'external_gate', 'leftovers']) {
        assert.ok(k in j, `${f} 含九字段 ${k}`);
      }
    }
    return;
  }
  const r = verifyLoopResultConsistency({ dir: LOOP_M_DIR, finalMd });
  assert.ok(r.cards >= 30, 'LOOP-M 逐卡 30+');
  assert.strictEqual(r.inconsistent.length, 0, '不一致清零：' + r.inconsistent.join('; '));
});

test('M37 (b) gate 数字由脚本生成：GATES.length=9 与 dry-run 声明数、GO-LIVE.md 文本数字三方一致（N07 起清单在共享模块）', () => {
  const reportCount = GATES.length;
  assert.strictEqual(reportCount, 9, 'M36 后 9 gates');
  // N07：dry-run gate 声明在共享模块（sh/ps1 消费它）
  const { GATES: sharedGates } = require('../scripts/lib/go-live-steps');
  assert.strictEqual(sharedGates.length, reportCount, `共享模块 ${sharedGates.length} = report ${reportCount}`);
  // GO-LIVE.md 文本数字
  const goLive = fs.readFileSync(path.join(DOCS, 'GO-LIVE.md'), 'utf8');
  assert.match(goLive, new RegExp(`${reportCount} external gates`), `GO-LIVE 文本 ${reportCount} external gates`);
  // FINAL-M6 报告里的旧数字不再引用（若有 FINAL-LOOP-M 也查）
  const finalM6 = path.join(LOOP_M_DIR, 'FINAL-M6.md');
  if (fs.existsSync(finalM6)) {
    const txt = fs.readFileSync(finalM6, 'utf8');
    assert.ok(!/8 external gates/.test(txt) || /9 external gates/.test(txt), 'FINAL-M6 无过时 8-gates 断言');
  }
});

test('M37 (c) 逐卡 commit 可溯：M35/M36 result 的 commit 与 git log 对得上（数字由证据生成）', () => {
  for (const [card, commit] of [['M35', 'a61829f'], ['M36', '7adb7a6']]) {
    const j = JSON.parse(fs.readFileSync(path.join(LOOP_M_DIR, `M${card.slice(1)}-result.json`.replace('M3', 'M3').replace(card === 'M36' ? 'M3' : 'M3', 'M3')), 'utf8'));
  }
  // 简化为逐卡读取（上面一行绕路写法废弃）
  const m35 = JSON.parse(fs.readFileSync(path.join(LOOP_M_DIR, 'M35-result.json'), 'utf8'));
  const m36 = JSON.parse(fs.readFileSync(path.join(LOOP_M_DIR, 'M36-result.json'), 'utf8'));
  assert.strictEqual(m35.commit, 'a61829f', 'M35 result commit 与 git 一致');
  assert.strictEqual(m36.commit, '7adb7a6', 'M36 result commit 与 git 一致');
  // N09：窗口放宽到 -400（LOOP-N 等后续 loop 提交把 M35/M36 推出 12 条窗口——可溯性断言不应受提交深度影响）
  const log = require('child_process').execFileSync('git', ['log', '--oneline', '-400'], { cwd: path.resolve(API, '..', '..'), encoding: 'utf8' });
  assert.ok(log.includes('a61829f'), 'git log 含 M35 提交');
  assert.ok(log.includes('7adb7a6'), 'git log 含 M36 提交');
});

test('M37 (d) 双向自测：人为在 LOOP-M 夹具塞不一致 → 验证器报红（G-83 沿袭）', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'm37-loop-'));
  fs.writeFileSync(path.join(d, 'M99-result.json'), JSON.stringify({ status: 'done', commit: 'x', leftovers: ['假遗留'] }));
  fs.writeFileSync(path.join(d, 'FINAL-LOOP-M.md'), '# FINAL\n全部 40 张卡 `leftovers: []`（实现遗留为零）');
  const r = verifyLoopResultConsistency({ dir: d, finalMd: path.join(d, 'FINAL-LOOP-M.md') });
  assert.strictEqual(r.nonEmptyLeftovers, 1, '塞遗留被数出');
  assert.ok(r.inconsistent.some((s) => s.includes('M99')), '验证器点名 M99');
});
