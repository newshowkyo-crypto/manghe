// N53 需求 3：wiring-check 静态断言的反向验证——去掉被断言的接线 → 这一条必须变红。
// 在临时目录做 H5 源码的轻量夹具（只放断言涉及的文件），先证明全绿，再逐条摘线证明变红。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { staticAssertions } = require('../scripts/wiring-check');
const { repoPath } = require('./helpers/repo-paths');

const H5_SRC = repoPath('base', 'src', 'h5', 'src'); // L04：从检出位置推导，不再写死盘符

function makeFixture(dir) {
  const cp = (rel) => {
    const dst = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(H5_SRC, rel), dst);
  };
  for (const rel of [
    'views/Home.vue', 'views/BoxDetail.vue', 'views/Balance.vue', 'views/Invite.vue', 'views/Warehouse.vue',
    'views/my/Cashout.vue', 'components/home/ActivityBanner.vue', 'components/home/TopWinners.vue',
    'components/home/DailyFreeTimer.vue', 'components/warehouse/RecycleDialog.vue',
    'components/warehouse/RedeemDialog.vue', 'components/warehouse/ShipDialog.vue',
    'router/index.js', 'utils/api.js', 'App.vue',
  ]) cp(rel);
}

const readFixture = (dir) => (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

function strip(rel, needle, dir) {
  const needles = Array.isArray(needle) ? needle : [needle];
  const p = path.join(dir, rel);
  let src = fs.readFileSync(p, 'utf8');
  for (const n of needles) {
    assert.ok(src.includes(n), '夹具里应有该接线: ' + rel + ' :: ' + n);
    src = src.split(n).join('/* removed-by-n53-reverse */');
  }
  fs.writeFileSync(p, src);
}

test('N53 反向验证：真实源码上全绿；逐条摘线 → 对应断言变红', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-wiring-'));
  makeFixture(dir);
  const read = readFixture(dir);
  // 1) 夹具 = 真实源码切片 → 全绿
  const base = staticAssertions(read);
  const failed = base.filter((a) => !a.pass);
  assert.strictEqual(failed.length, 0, '夹具应全绿: ' + JSON.stringify(failed));
  console.log('  夹具全绿 ' + base.length + ' 条');
  // 2) 逐条摘线
  const samples = [
    { rel: 'views/Home.vue', needle: "router.push('/fair/box/'" , name: 'Home→fair/box 公示链接' },
    { rel: 'components/home/ActivityBanner.vue', needle: "go('/campaign/signin')", name: 'Home→campaign/signin(组件)' },
    { rel: 'views/BoxDetail.vue', needle: ["api.post('/fair/open'", "router.push('/fair/open/'", "fair/open 新流程"], name: 'BoxDetail→fair/open' },
    { rel: 'components/warehouse/RedeemDialog.vue', needle: 'redeem_digital', name: 'Warehouse→redeem(对话框)' },
    { rel: 'views/my/Cashout.vue', needle: '/user/cashout', name: 'Cashout→submit' },
    { rel: 'router/index.js', needle: "path: '/cashout'", name: 'router→/cashout' },
    { rel: 'views/Invite.vue', needle: 'invite_summary', name: 'Invite→invite_summary' },
  ];
  for (const s of samples) {
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-wiring-'));
    makeFixture(dir2);
    strip(s.rel, s.needle, dir2);
    const after = staticAssertions(readFixture(dir2));
    const hit = after.find((a) => a.name === s.name);
    assert.ok(hit, '断言存在: ' + s.name);
    assert.strictEqual(hit.pass, false, `摘线后应变红: ${s.name}（${s.rel} 去掉 ${s.needle}）`);
    console.log('  摘线变红: ' + s.name);
    fs.rmSync(dir2, { recursive: true, force: true });
  }
  // 「不得出现」类断言的反向样本：加入坏形态 → 变红
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-wiring-'));
  makeFixture(dir3);
  const apiPath = path.join(dir3, 'utils/api.js');
  fs.writeFileSync(apiPath, fs.readFileSync(apiPath, 'utf8') + '\nwindow.location.href = \'/login\';\n');
  const after3 = staticAssertions(readFixture(dir3));
  assert.strictEqual(after3.find((a) => a.name === 'UI审计 拦截器 401 不得整页跳转').pass, false, '加回整页跳转应变红');
  console.log('  加坏形态变红: UI审计 拦截器 401 不得整页跳转');
  fs.rmSync(dir3, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('N53 静态断言：needle 无空串（空 needle 恒真）', () => {
  // 从 wiring-check 源码静态抓 staticAssertions 里的 needle 字面量，全部非空
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'scripts', 'wiring-check.js'), 'utf8');
  const body = src.slice(src.indexOf('function staticAssertions'), src.indexOf('module.exports'));
  const needles = [...body.matchAll(/hasR\([^,]+,\s*((?:'(?:[^'\\]|\\.)*')|(?:"(?:[^"\\]|\\.)*"))\s*\)/g)].map((m) => m[1].slice(1, -1));
  assert.ok(needles.length >= 20, 'needle 数量合理: ' + needles.length);
  const empty = needles.filter((n) => !n.trim());
  assert.deepStrictEqual(empty, [], '存在空 needle: ' + JSON.stringify(empty));
  console.log('  needle ' + needles.length + ' 条全部非空');
});
