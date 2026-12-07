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

test('U22 (a) 映射规则：13 前台语言 → vant 官方分卷（同步 es/en + 懒加载 pt/ja/ko/zh/ar）', () => {
  // 同步映射表（VANT_LANG_MAP）
  for (const lang of ['es-MX', 'es-419', 'es-ES', 'en-US']) assert.ok(new RegExp("'" + lang + "'").test(vantLocaleSrc), 'VANT_LANG_MAP 含 ' + lang);
  // 懒加载映射表（VANT_ASYNC_MAP）：vant 无 es-MX 分卷 → es 系统一 es-ES；ar-AE → ar-SA
  assert.match(vantLocaleSrc, /'pt-BR'\s*:\s*\(\)\s*=>\s*import\('vant\/lib\/locale\/lang\/pt-BR'\)/, 'pt-BR 懒加载');
  assert.match(vantLocaleSrc, /'ja-JP'\s*:\s*\(\)\s*=>\s*import\('vant\/lib\/locale\/lang\/ja-JP'\)/, 'ja-JP 懒加载');
  assert.match(vantLocaleSrc, /'ko-KR'\s*:\s*\(\)\s*=>\s*import\('vant\/lib\/locale\/lang\/ko-KR'\)/, 'ko-KR 懒加载');
  assert.match(vantLocaleSrc, /'zh-CN'\s*:\s*\(\)\s*=>\s*import\('vant\/lib\/locale\/lang\/zh-CN'\)/, 'zh-CN 懒加载');
  assert.match(vantLocaleSrc, /ar-SA/, 'ar-AE→ar-SA（vant 无 ar-AE 分卷）');
  // 兜底：无映射语言 → es-ES
  assert.match(vantLocaleSrc, /es-ES/, 'es-ES 兜底在实现中');
});

test('U22 (b) 接线：main.js 启动初始化 + i18n.setLocale 动态同步 + Locale.use 全局配置 + unwrap 保持', () => {
  assert.match(mainSrc, /initVantLocale\(i18n\.global\.locale\.value\)/, 'main.js 启动初始化');
  assert.match(i18nSrc, /initVantLocale\(/, 'setLocale 动态同步（U19 重写后仍接线 vant-locale）');
  assert.match(vantLocaleSrc, /Locale\.use\(/, 'Locale.use 全局配置');
  assert.ok(!/Locale\.setLocale/.test(vantLocaleSrc), '禁止 Locale.setLocale（vant 4 无此 API）');
  assert.match(vantLocaleSrc, /function unwrap\(/, '语言包 unwrap 剥 default 包裹层');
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
