// N53：regression-all 判定与汇总函数的纯函数测试——喂样例退出码与输出，不真跑主流程。
const { test } = require('node:test');
const assert = require('node:assert');

const { judge, summarize } = require('../scripts/regression-all');

test('N53 判定：8 项各自通过与不过', () => {
  // 1 npm test
  assert.strictEqual(judge(1, 0, 'ok 1\n# pass 768\n# fail 0').pass, true);
  assert.strictEqual(judge(1, 1, '# pass 100\n# fail 3').pass, false, '退出码非 0');
  assert.strictEqual(judge(1, 0, 'ok 1\n# fail 2').pass, false, '退出码 0 但输出含 fail>0');
  // 2 e2e
  assert.strictEqual(judge(2, 0, '[e2e] 结果: 42/42 PASS').pass, true);
  assert.strictEqual(judge(2, 0, '[e2e] 结果: 40/42 PASS').pass, false, 'N ≠ M');
  assert.strictEqual(judge(2, 1, '[e2e] 结果: 42/42 PASS').pass, false, '退出码非 0');
  // 3 wiring
  assert.strictEqual(judge(3, 0, '[wiring] 结果: 43/43 PASS → x').pass, true);
  assert.strictEqual(judge(3, 0, '[wiring] 结果: 42/43 PASS').pass, false);
  // 4/5 构建
  assert.strictEqual(judge(4, 0, 'built in 3s').pass, true);
  assert.strictEqual(judge(4, 2, 'error TS1234').pass, false);
  assert.strictEqual(judge(5, 0, 'built in 5s').pass, true);
  // 6 缺键扫描
  assert.strictEqual(judge(6, 0, 'x\n[scan-keys] OK（三语一致）').pass, true);
  assert.strictEqual(judge(6, 0, 'x\n[scan-keys] FAIL: y').pass, false, '输出像失败但退出码 0');
  assert.strictEqual(judge(6, 1, '[scan-keys] FAIL: y').pass, false);
  // 7/8 静态检查
  assert.strictEqual(judge(7, 0, '133 个 SFC 全部通过').pass, true);
  // 判定按卡内口径：退出码 0 且输出含『个 SFC 全部通过』字样（数字在字样里，无需另验）
  assert.strictEqual(judge(7, 1, '').pass, false);
  assert.strictEqual(judge(8, 0, 'h5-ref-check: 0 可疑引用').pass, true);
  assert.strictEqual(judge(8, 1, '发现 3 处可疑引用').pass, false);
  console.log('  判定 8 项通过/不过样例全对');
});

test('N53 汇总：任一项不过 → 退出码 1 且 new_failures 列出项名；全过 → 0，JSON 键与执行书 §5 一致', () => {
  const allPass = [
    { name: '全量测试', pass: true, passCount: 'pass=768 fail=0' },
    { name: 'e2e', pass: true, passCount: '42/42' },
    { name: '接线检查', pass: true, passCount: '43/43' },
    { name: 'H5 构建', pass: true, passCount: 'OK' },
    { name: '后台构建', pass: true, passCount: 'OK' },
    { name: '缺键扫描', pass: true, passCount: 'OK' },
    { name: 'SFC 未定义引用', pass: true, passCount: 'OK' },
    { name: '引用检查', pass: true, passCount: 'OK' },
  ];
  const ok = summarize(allPass, { npmTestOut: '# pass 768\n# fail 0' });
  assert.strictEqual(ok.exitCode, 0);
  assert.deepStrictEqual(ok.json.new_failures, []);
  for (const k of ['npm_test', 'tests_total', 'tests_skipped', 'e2e', 'wiring', 'h5_build', 'admin_build', 'new_failures', 'scan_keys', 'h5_undef', 'h5_ref']) {
    assert.ok(Object.prototype.hasOwnProperty.call(ok.json, k), 'JSON 缺键: ' + k);
  }
  assert.strictEqual(ok.json.tests_total, 768);

  const withFail = allPass.map((x, i) => (i === 1 ? { ...x, pass: false, passCount: '40/42' } : x));
  const bad = summarize(withFail, { npmTestOut: '# pass 768\n# fail 0' });
  assert.strictEqual(bad.exitCode, 1);
  assert.deepStrictEqual(bad.json.new_failures, ['e2e']);
  console.log('  全过 → 0；e2e 挂 → 1 + new_failures=[e2e]；JSON 键 11 个齐');
});
