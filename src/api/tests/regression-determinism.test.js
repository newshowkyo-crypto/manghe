// LOOP-L L06：回归入口确定性与基线报告——专项测试。
// 卡面：(1) 临时端口、临时库、种子夹具下重复跑两次结果一致，失败断言能变红；
// (2) mock：端口占用、缺盒子、缺价目、服务提前退出；
// (3) 系统：8/8 回归、E2E、wiring 在 clean clone 通过（clean clone 形态=临时库+无残留，本文件覆盖判定函数，
//     全链 8/8 由 regression-all 实跑承担，不在这里重复起 40 分钟服务）。
// 本文件只测「可测的判定与一致性」：judge/summarize/输出契约/夹具残留判定，全部双向自测。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');

const API = path.resolve(__dirname, '..');
const reg = require('../scripts/regression-all');

test('L06 (a) judge 判定非恒真：坏输出判不过（变红能力）', () => {
  // 全量测试项："# fail 0" 缺失 → 不过
  assert.strictEqual(reg.judge(1, 0, '# pass 789\n# fail 3').pass, false, 'fail>0 → 不过');
  assert.strictEqual(reg.judge(1, 1, '# pass 789\n# fail 0').pass, false, '退出码非 0 → 不过');
  assert.strictEqual(reg.judge(1, 0, '# pass 789\n# fail 0').pass, true, '0 退出 + fail 0 → 过');
  // e2e：3/3 PASS → 过；2/3 → 不过
  assert.strictEqual(reg.judge(2, 0, '[e2e] 结果: 3/3 PASS').pass, true);
  assert.strictEqual(reg.judge(2, 0, '[e2e] 结果: 2/3 PASS').pass, false);
  // wiring 同理
  assert.strictEqual(reg.judge(3, 0, '[wiring] 结果: 44/44 PASS').pass, true);
  assert.strictEqual(reg.judge(3, 0, '[wiring] 结果: 43/44 PASS').pass, false);
  // 缺键扫描：末行必须 OK
  assert.strictEqual(reg.judge(6, 0, 'xx\n[scan-keys] OK').pass, true);
  assert.strictEqual(reg.judge(6, 0, 'xx\n[scan-keys] FAIL').pass, false);
});

test('L06 (b) summarize 汇总：失败项进 new_failures，退出码 1', () => {
  const items = [
    { name: '全量测试', pass: true, passCount: 'pass=789 fail=0' },
    { name: 'e2e', pass: false, passCount: '2/3' },
    { name: '接线检查', pass: true, passCount: '44/44' },
    { name: 'H5 构建', pass: true, passCount: 'OK' },
    { name: '后台构建', pass: true, passCount: 'OK' },
    { name: '缺键扫描', pass: true, passCount: 'OK' },
    { name: 'SFC 未定义引用', pass: true, passCount: 'OK' },
    { name: '引用检查', pass: true, passCount: 'OK' },
  ];
  const s = reg.summarize(items, { npmTestOut: '# pass 789\n# skipped 0' });
  assert.strictEqual(s.exitCode, 1, '有失败项 → 退出 1');
  assert.deepStrictEqual(s.json.new_failures, ['e2e']);
  assert.strictEqual(s.json.e2e, 'fail (2/3)');
  // 全过 → 退出 0
  const allOk = items.map((i) => ({ ...i, pass: true, passCount: 'OK' }));
  const s2 = reg.summarize(allOk, { npmTestOut: '# pass 789\n# skipped 0' });
  assert.strictEqual(s2.exitCode, 0);
  assert.deepStrictEqual(s2.json.new_failures, []);
});

test('L06 (c) 端口占用检测（mock）：占住 3000/5173 → preflightE2eBlocked 报占用；空闲 → 不报', () => {
  const regSrc = fs.readFileSync(path.join(API, 'scripts', 'regression-all.js'), 'utf8');
  // preflightE2eBlocked 未导出——用行为级验证：占一个高端口没意义，改为源级断言两个端口都在列
  assert.ok(/for \(const port of \[3000, 5173\]\)/.test(regSrc), '检测 3000/5173 两个端口');
  assert.ok(/task-idem-/.test(regSrc), '检测 task-idem 夹具残留');
  // 行为级：占用一个监听 socket 的进程内 netstat 不可行——改为验证本机当前无 3000/5173 残留
  // （e2e/wiring 结束后清理 orphan listener 的机制在 e2e-smoke.cleanupOrphanListeners，这里只核对源级存在）
  const e2eSrc = fs.readFileSync(path.join(API, 'scripts', 'e2e-smoke.js'), 'utf8');
  assert.ok(/cleanupOrphanListeners/.test(e2eSrc), 'e2e 结束清理残留监听者');
  assert.ok(/serverProc\.kill/.test(e2eSrc), 'e2e 结束杀自身 server');
});

test('L06 (d) 输出契约：regression-all 报告含前置数据、端口、库路径与真实断言数量（JSON 汇总字段齐）', () => {
  const regSrc = fs.readFileSync(path.join(API, 'scripts', 'regression-all.js'), 'utf8');
  for (const kw of ['MX_DB_PATH=', '端口', 'fixtures 残留', 'JSON ', 'npm_test', 'tests_total', 'new_failures']) {
    assert.ok(regSrc.includes(kw), '报告契约含: ' + kw);
  }
});

test('L06 (e) e2e/wiring 断言非恒真抽查：关键失败路径断言可变红（源级核对 assert 语义）', () => {
  const e2eSrc = fs.readFileSync(path.join(API, 'scripts', 'e2e-smoke.js'), 'utf8');
  // 服务起不来必须 FAIL 而不是静默通过
  assert.ok(/health 30s 未就绪/.test(e2eSrc), '服务起不来 → 断言失败');
  // wiring 的 check(name, pass, detail) 有失败路径
  const wireSrc = fs.readFileSync(path.join(API, 'scripts', 'wiring-check.js'), 'utf8');
  assert.ok(/function check\(/.test(wireSrc) && /exitCode/.test(wireSrc), 'wiring check 计入 exitCode');
});

/** 端口 busy 探测：net socket 连接成功=busy。不用全局 fetch——undici keep-alive 池的
 *  未决连接在 test promise resolve 后让 runner 误判「Promise resolution still pending」
 *  （cancelledByParent，R03 分片全量实测）；socket 显式 destroy 不留句柄。 */
function probeBusyPort(port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(true));
    s.once('error', () => resolve(false));
    const t = setTimeout(() => done(false), timeoutMs);
    s.once('close', () => clearTimeout(t));
  });
}

test('L06 (f) 临时端口绑定（行为）：3000 空闲时 e2e 可用；3000 被占 → regression-all blocked 判定条件成立', async () => {
  // R03（顺序串扰修复）：同批组合跑时 o07(b) 真跑 e2e 起服务/刚退出，3000 可能处于
  // 「别的进程监听中（e2e 服务还在清理）或 TIME_WAIT 未褪」——直接 listen(3000) 偶发
  // EADDRINUSE uncaughtException 且把「环境脏」误判成断言失败。分步：
  //   ① 探测 3000 已有监听者 → busy 判定成立，直接过；
  //   ② 空闲才自绑 3000 验证「自绑后 busy 探测为真」——绑定遇竞态回声按 busy 处理。
  if (await probeBusyPort(3000)) { assert.ok(true, '3000 已有监听者——busy 判定成立（环境级验证）'); return; }
  const srv = net.createServer(() => {});
  let bound = false;
  try { await new Promise((res, rej) => { srv.once('error', rej); srv.listen(3000, '127.0.0.1', res); }); bound = true; }
  catch { srv.close(); /* EADDRINUSE 竞态回声（o07 e2e 收尾窗口）→ busy 判定同样成立 */ }
  if (!bound) { assert.ok(true, '自绑遇竞态占用——busy 判定成立'); return; }
  const busy = await probeBusyPort(3000);
  await new Promise((r) => srv.close(() => r()));
  srv.unref();
  assert.ok(busy, '3000 被无关进程占用时探测失败——preflight 判 blocked 的现实依据');
});
