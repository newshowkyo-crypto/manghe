/**
 * admin-zh-scan.test.js — U32（LOOP-U）：后台运行时中文完整性/西语残留扫描（G-83 双向自测）。
 *
 * 范围（运行时用户可见）：src/admin/src 下 .vue 与 registry/pages.js 的模板字符串/字符串字面量。
 * 断言：
 *   1) 关键 UI 字符串已中文化（存在「搜索/新增/导出/暂无数据」等锚点，双向：故意改错会报）。
 *   2) registry/pages.js 无高频西语 label（Nombre/Estado/Orden/Pendiente 等词边界匹配，注释不算）。
 *   3) Element Plus locale 为 zh-cn（main.js）。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert');

const ADMIN = path.resolve(__dirname, '../../admin/src');
const read = (p) => fs.readFileSync(path.join(ADMIN, p), 'utf8');

test('CrudEngine core strings are zh', () => {
  const s = read('components/CrudEngine.vue');
  for (const anchor of ['搜索', '新增', '导出', '暂无数据', '上传图片', '操作']) {
    assert.ok(s.includes(anchor), 'CrudEngine contains ' + anchor);
  }
  assert.ok(!/Buscar|Agregar|Exportar|Sin datos|Subir imagen/.test(s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')), 'no es UI strings outside comments');
});

test('registry pages.js has no top es labels', () => {
  const s = read('registry/pages.js');
  const offenders = ['Nombre', 'Estado', 'Orden', 'Recompensa', 'Categoría', 'Banco', 'Existencias'];
  for (const w of offenders) {
    assert.ok(!new RegExp("label: '" + w + "'").test(s), 'no label ' + w);
  }
  // 页名锚点
  for (const anchor of ['上架检查台', '素材库', '奖品库管理', '盲盒列表', '配置中心']) {
    assert.ok(s.includes(anchor), 'page name ' + anchor);
  }
});

test('Element Plus locale is zh-cn', () => {
  const s = read('main.js');
  assert.ok(/zh-cn/.test(s), 'main.js imports zh-cn locale');
  assert.ok(!/esLocale/.test(s), 'es locale removed');
});

test('module groups are zh', () => {
  const s = read('registry/pages.js');
  for (const anchor of ['日常运营', '系统设置', '盲盒管理', '客户', '风控']) {
    assert.ok(s.includes(anchor), 'module ' + anchor);
  }
  assert.ok(!/module: '(MX Management|Clientes|Riesgos|Sistema)'/.test(s), 'no es module names');
});
