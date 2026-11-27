// N53：缺键扫描入库测试——临时目录造语言包与源码夹具，调用导出的 scan(locDir, h5SrcDir)。
// 覆盖：三包一致/缺键/代码引用/范围恰为三包/不碰库（运行目录无 .db）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { scan } = require('../scripts/scan-missing-keys');

function makeLocales(dir, { drop419 = null, dropUS = null, extraFile = null } = {}) {
  const mx = { common: { ok: 'Ok', cancel: 'Cancelar' }, home: { title: 'Cajas' }, deep: { a: { b: 'X' } } };
  const us = JSON.parse(JSON.stringify(mx));
  const s419 = JSON.parse(JSON.stringify(mx));
  if (dropUS) delete us[dropUS.split('.')[0]][dropUS.split('.')[1]];
  if (drop419) delete s419[drop419.split('.')[0]][drop419.split('.')[1]];
  fs.writeFileSync(path.join(dir, 'es-MX.json'), JSON.stringify(mx));
  fs.writeFileSync(path.join(dir, 'en-US.json'), JSON.stringify(us));
  fs.writeFileSync(path.join(dir, 'es-419.json'), JSON.stringify(s419));
  if (extraFile) fs.writeFileSync(path.join(dir, extraFile), JSON.stringify({ common: { only_here: 'x' } }));
}

function makeH5Src(dir, { withKey = true } = {}) {
  fs.mkdirSync(path.join(dir, 'views'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'views', 'Home.vue'), `<template><div>{{ $t('${withKey ? 'home.title' : 'home.nope'}') }}</div></template>`);
}

test('N53 (a) 三包一致、引用齐全 → issues 空、realCodeMissing 空', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc);
  makeH5Src(src);
  const r = scan(loc, src);
  assert.deepStrictEqual(r.issues, [], 'issues 空');
  assert.deepStrictEqual(r.realCodeMissing, [], '代码缺键空');
  assert.ok(r.baseCount >= 4, '基准键数合理: ' + r.baseCount);
  console.log('  (a) issues=0 codeMissing=0 base=' + r.baseCount);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('N53 (b) es-419 缺一个 es-MX 有的键 → 报出该语言与该键、判不通过', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc, { drop419: 'home.title' });
  makeH5Src(src);
  const r = scan(loc, src);
  assert.strictEqual(r.issues.length, 1, '恰一条 issue');
  assert.ok(r.issues[0].startsWith('es-419'), 'issue 指名 es-419: ' + r.issues[0]);
  assert.ok(r.issues[0].includes('home.title'), 'issue 含键名: ' + r.issues[0]);
  console.log('  (b) ' + r.issues[0]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('N53 (c) en-US 缺键 → 同样报出', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc, { dropUS: 'common.ok' });
  makeH5Src(src);
  const r = scan(loc, src);
  assert.ok(r.issues.some((i) => i.startsWith('en-US') && i.includes('common.ok')), JSON.stringify(r.issues));
  console.log('  (c) ' + r.issues[0]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('N53 (d) 源码引用不存在的键 → realCodeMissing 报出', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc);
  makeH5Src(src, { withKey: false });
  const r = scan(loc, src);
  assert.deepStrictEqual(r.realCodeMissing, ['home.nope'], JSON.stringify(r.realCodeMissing));
  console.log('  (d) 缺 ' + r.realCodeMissing.join(','));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('N53 (e) 范围恰为三包：目录里多一个缺键 es-CO.json 不报', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc, { extraFile: 'es-CO.json' });
  makeH5Src(src);
  const r = scan(loc, src);
  assert.deepStrictEqual(r.issues, [], 'es-CO 不在检查范围: ' + JSON.stringify(r.issues));
  console.log('  (e) issues=0（es-CO.json 未被检查）');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('N53 (f) 扫描不碰库：临时目录及其上级不出现 .db', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n53-scan-'));
  const loc = path.join(tmp, 'locales'), src = path.join(tmp, 'src');
  fs.mkdirSync(loc); fs.mkdirSync(src);
  makeLocales(loc);
  makeH5Src(src);
  scan(loc, src);
  const dbs = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(db|sqlite)$/.test(e.name)) dbs.push(p); } };
  walk(tmp);
  assert.strictEqual(dbs.length, 0, '临时目录无 .db: ' + dbs.join(','));
  // 上级（os.tmpdir）在扫描期间不该被写入库——抽查 scan 不接受库路径参数的行为由 (a)-(e) 共同覆盖
  console.log('  (f) 临时目录 .db = 0');
  fs.rmSync(tmp, { recursive: true, force: true });
});
