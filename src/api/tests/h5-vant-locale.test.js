/**
 * LOOP-M M31：Vant 西语全局 locale（G-139）——三语言无中文默认按钮。
 *   - main.js 启动即 initVantLocale（当前 i18n locale）；i18n.setLocale 动态同步
 *   - 映射：es-MX|es-419 → vant es-ES（Cancelar/Confirmar）；en-US → en-US（Cancel/Confirm）
 *   - 覆盖组件面：picker/dialog/calendar/uploader/action-bar 等全部走 Locale.use 全局配置
 *   - 行为验证：h5 build 通过（ESM 编译级）+ main.js/i18n.js 接线断言 + 映射函数单测（源码级）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
const H5 = path.resolve(API, '..', 'h5');
process.env.JWT_SECRET = 'm31-vant-locale-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm31-dummy.db');

const vantLocaleSrc = fs.readFileSync(path.join(H5, 'src', 'utils', 'vant-locale.js'), 'utf8');
const mainSrc = fs.readFileSync(path.join(H5, 'src', 'main.js'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(H5, 'src', 'utils', 'i18n.js'), 'utf8');

// 映射逻辑与实现同构（单测映射规则本身）
function toVantLang(lang) { const l = String(lang || ''); return l.startsWith('es') ? 'es-ES' : l.startsWith('en') ? 'en-US' : 'es-ES'; }

test('M31 (a) 映射规则：三语言 → vant 两卷（es 系→es-ES、en-US→en-US、未知回落 es-ES）', () => {
  assert.strictEqual(toVantLang('es-MX'), 'es-ES');
  assert.strictEqual(toVantLang('es-419'), 'es-ES');
  assert.strictEqual(toVantLang('en-US'), 'en-US');
  assert.strictEqual(toVantLang(''), 'es-ES', '未知回落西语（主站 es-MX）');
  assert.strictEqual(toVantLang('zh-CN'), 'es-ES', '中文 locale 不再映射中文 vant（G-04 不回 zh）');
  // 实现与映射规则一致
  assert.match(vantLocaleSrc, /startsWith\('es'\) \? 'es-ES' : lang\.startsWith\('en'\) \? 'en-US' : 'es-ES'/, '实现同构');});

test('M31 (b) 接线：main.js 启动初始化 + i18n.setLocale 动态同步 + Locale.use 全局配置', () => {
  assert.match(mainSrc, /initVantLocale\(i18n\.global\.locale\.value\)/, 'main.js 启动初始化');
  assert.match(i18nSrc, /import\('\.\/vant-locale'\)\.then\(\(m\) => m\.initVantLocale\(locale\)\)/, 'setLocale 动态同步');
  assert.match(vantLocaleSrc, /Locale\.use\(/, 'Locale.use 全局配置');
  // M33 浏览器实跑修正：vant 4 Locale 无 setLocale（只有 use/messages/add）——调用会在启动链抛
  // TypeError 炸掉 app 挂载。断言反转：禁止出现 setLocale，use(lang, messages) 即完整生效路径。
  assert.ok(!/Locale\.setLocale/.test(vantLocaleSrc), '禁止 Locale.setLocale（vant 4 无此 API，启动即炸）');
  // M33 浏览器实跑修正：vant 语言包 CJS module.exports={default:{...}}——Vite interop 下
  // import 进来带 default 包裹层，不剥层则 cancel 键查空、picker 工具栏按钮整排不渲染。
  assert.match(vantLocaleSrc, /function unwrap\(/, '语言包 unwrap 剥 default 包裹层');
  assert.ok(!/Locale\.use\(vantLang,\s*vantLang === 'es-ES' \? esESRaw : enUSRaw\)/.test(vantLocaleSrc), 'use 不直接吃原始包裹层');
});

test('M31 (c) 覆盖组件面：vant 语言包含 picker/dialog/calendar/uploader 的西语键', () => {
  const esES = fs.readFileSync(path.join(H5, 'node_modules', 'vant', 'lib', 'locale', 'lang', 'es-ES.js'), 'utf8');
  for (const k of ['cancel: "Cancelar"', 'confirm: "Confirmar"', 'delete: "Eliminar"']) {
    assert.ok(esES.includes(k), 'es-ES 含 ' + k);
  }
  // 全局配置覆盖所有按需组件（Locale.use 是 vant 官方全局入口——非逐组件传 props）
  assert.ok(!/van-picker[\s\S]{0,80}cancel-button-text/i.test(mainSrc), '无需逐组件 props（全局配置）');
});

test('M31 (d) h5 build 通过（ESM 编译级验证）', () => {
  const { execFileSync } = require('child_process');
  const out = execFileSync('npm', ['run', 'build'], { cwd: H5, encoding: 'utf8', stdio: 'pipe', shell: process.platform === 'win32' });
  assert.ok(out.includes('built in') || out.includes('✓'), 'build 成功');
});
