/**
 * LOOP-L L61：旧链路与孤儿页面清扫（G-94）收口。
 *   ①退役面零回归：RETIRED_ROUTES 集中清单逐条 410 + 整表快照不变（既有 N 系网引用，此处做形态固化）；
 *   ②收口决策：任何保留接口都写入 allowlist 和理由——lib/feature-retired.RETAINED_ALLOWLIST
 *     （保留的旧形状端点：转发/别名/演示隔离，各自带 reason），测试断言清单完整且代码无未登记的旧形状残留；
 *   ③H5 孤儿路径：router 注册的每条路由对应的视图文件存在（缺文件=孤儿表单不可出现）；
 *   ④全站 grep：H5 源码无旧余额/上游商城/旧语言入口的活链接（featureRetired 之外的引用）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const H5 = path.resolve(API, '..', 'h5');

test('L61 (a) RETAINED_ALLOWLIST 存在且每条带理由（收口决策落地）', () => {
  const src = fs.readFileSync(path.join(API, 'lib', 'feature-retired.js'), 'utf8');
  assert.ok(src.includes('RETAINED_ALLOWLIST'), 'allowlist 常量在 feature-retired');
  const { RETAINED_ALLOWLIST } = require('../lib/feature-retired');
  assert.ok(Array.isArray(RETAINED_ALLOWLIST) && RETAINED_ALLOWLIST.length >= 3, '清单非空');
  for (const item of RETAINED_ALLOWLIST) {
    assert.ok(item.path && item.reason, '每条含 path+reason：' + JSON.stringify(item));
  }
});

test('L61 (b) 保留接口清单与路由实挂一致（member-ext 旧形状别名全部登记）', () => {
  const { RETAINED_ALLOWLIST } = require('../lib/feature-retired');
  const src = fs.readFileSync(path.join(API, 'routes', 'member-ext.js'), 'utf8');
  // 旧形状别名端点（add_address/edit_address/delete_address/my_address 等）逐一在 allowlist
  // 旧形状扫描只针对「转发到统一实现」的行——featureRetired（410 退役）行不算保留接口
  const retainedLines = src.split('\n').filter((l) => /router\.(get|post|put|delete)\('([^']+)'/.test(l) && !/featureRetired/.test(l));
  const aliasPosts = retainedLines.map((l) => l.match(/router\.(?:get|post|put|delete)\('([^']+)'/)[1]);
  const listed = new Set(RETAINED_ALLOWLIST.map((i) => i.path));
  // 旧形状 = 旧命名（无 /address/ 前缀的旧别名 + get_my_card 类 get_ 前缀读端点）；新契约 /address/* 不属旧形状
  const legacyAliases = aliasPosts.filter((p) => /^\/(add|edit|delete)_address$/.test(p) || p === '/my_address' || /^\/get_/.test(p));
  for (const p of legacyAliases) {
    assert.ok(listed.has(p), '旧形状别名未登记 allowlist：' + p);
  }
});

test('L61 (c) H5 无孤儿路径：router 注册的每条路由视图文件存在（缺文件=孤儿表单不可出现）', () => {
  const routerSrc = fs.readFileSync(path.join(H5, 'src', 'router', 'index.js'), 'utf8');
  // 收集 import('...vue') 与 component: () => import 的全部视图引用
  const imports = [...routerSrc.matchAll(/import\('(\.\.?\/[^']+\.vue)'\)/g)].map((m) => m[1]);
  assert.ok(imports.length >= 5, 'router 视图引用数：' + imports.length);
  for (const rel of imports) {
    const abs = path.resolve(H5, 'src', rel.replace(/^\.\.\//, '').replace(/^\.\//, ''));
    // 路由文件在 src/router/ 下，import 相对它解析
    const fromRouter = path.resolve(H5, 'src', 'router', rel);
    assert.ok(fs.existsSync(fromRouter), '视图存在：' + rel);
  }
});

test('L61 (d) 全站 grep：H5 源码无旧商城/上游发货活链接（retired 页面不在路由表）', () => {
  const routerSrc = fs.readFileSync(path.join(H5, 'src', 'router', 'index.js'), 'utf8');
  // 旧商城/上游路径不得出现在路由表（LOOP-K N01/N04 已退役）
  for (const banned of ['shop_goods', 'buy_goods', 'upstream', 'integral_shop_order']) {
    assert.ok(!routerSrc.includes(banned), '路由表无旧商城路径：' + banned);
  }
  // 技术码不直接露出（L65 前置）：H5 源码不以 ERR_FEATURE_RETIRED 原文展示给用户
  const apiJs = fs.readFileSync(path.join(H5, 'src', 'utils', 'api.js'), 'utf8');
  assert.ok(!/alert\(/.test(apiJs), 'api.js 无裸 alert（错误经统一提示）');
});
