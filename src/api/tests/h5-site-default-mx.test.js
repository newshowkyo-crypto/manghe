/**
 * LOOP-M M34：默认站点与语言扫描（G-141）。
 *   卡面目标：修复旧 zh-CN/CNY 默认、中文技术文案、Vant 文案和文档旧数字。
 *   - config/sites.js default 站仍 defaultLocale: 'zh-CN' / defaultCurrency: 'CNY' /
 *     timezone: 'Asia/Shanghai' —— 主站默认必须 es-MX / MXN / America/Mexico_City
 *   - utils/i18n.js：无偏好时回落 es-MX（主站）、旧偏好 zh-CN 不再复活、LOCALES 三语言
 *   - 首访扫描：h5 运行时可达文件不得有用户可见中文文案（模板文本/文案字面量）——
 *     注释里的中文不算（技术注释保留中文是仓库惯例）
 *   - Vant 文案：es-ES 语言包键由 h5-vant-locale.test 固化（复跑联测）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const H5 = path.resolve(__dirname, '..', '..', 'h5');
process.env.JWT_SECRET = 'm34-site-locale-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm34-dummy.db');

// W09（LOOP-W）：V01（4fae19f）删除死文件 config/sites.js——多站点配置真身在 utils/sites.js（内容契约未变），测试读路径对齐
const sitesSrc = fs.readFileSync(path.join(H5, 'src', 'utils', 'sites.js'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(H5, 'src', 'utils', 'i18n.js'), 'utf8');

test('M34 (a) default 站旧默认修复：defaultLocale es-MX / defaultCurrency MXN / 时区墨西哥', () => {
  // 抠出 default 站配置块（第一个站点定义起至下一个站点定义止）
  // W09（LOOP-W）：utils/sites.js 站点键为带引号形态 'default': { ——兼容两种键书写
  const m = sitesSrc.match(/'?default'?:\s*\{[\s\S]*?\n  \},/);
  assert.ok(m, 'default 站配置块存在');
  const block = m[0];
  assert.match(block, /defaultLocale:\s*'es-MX'/, 'default 站 defaultLocale=es-MX');
  assert.match(block, /defaultCurrency:\s*'MXN'/, 'default 站 defaultCurrency=MXN');
  assert.match(block, /timezone:\s*'America\/Mexico_City'/, 'default 站时区=America/Mexico_City');
  assert.ok(!/zh-CN/.test(block), 'default 站不再含 zh-CN');
  assert.ok(!/'CNY'/.test(block), 'default 站不再含 CNY');
});

test('M34 (b) i18n 无偏好回落 es-MX：主站默认西语、旧 zh-CN 偏好按国别回落不复活中文', () => {
  assert.match(i18nSrc, /return 'es-MX'/, 'detectLocale 兜底 es-MX');
  assert.match(i18nSrc, /fallbackLocale:\s*'en-US'/, 'fallback en-US（G-04 三语言）');
  assert.ok(!/locale:\s*'zh-CN'/.test(i18nSrc), 'createI18n 初始 locale 不再是 zh-CN');
  // 三语言键集：LOCALES 恰 en-US/es-MX/es-419
  for (const l of ["'en-US'", "'es-MX'", "'es-419'"]) {
    assert.ok(i18nSrc.includes(l), 'LOCALES 含 ' + l);
  }
});

test('M34 (c) stores/user.js locale 默认不再 zh-CN（state 默认 es-MX）', () => {
  const src = fs.readFileSync(path.join(H5, 'src', 'stores', 'user.js'), 'utf8');
  assert.ok(!/localStorage\.getItem\('locale'\) \|\| 'zh-CN'/.test(src), '不再 zh-CN 兜底');
});

test('M34 (d) 首访扫描：h5 运行时文件用户可见中文文案清零（注释豁免；U20 豁免语言选择器 endonym）', () => {
  // W09（LOOP-W）：src/config 已随 V01 死文件清理移除——扫描根改为现存的运行时目录（含 router）
  const roots = ['src/components', 'src/views', 'src/stores', 'src/utils', 'src/router'];
  // U20（LOOP-U）：语言选择器 LOCALES 的 label 是 endonym（日本語/简体中文/العربية——本来就是该语言的文字），
  // 不属于「用户可见中文文案」违规；命中行为 endonym label 时豁免。
  const ENDONYM_OK = /label: '(日本語|한국어|简体中文|繁體中文|العربية)'/;
  const offenders = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!/\.(js|vue)$/.test(e.name)) continue;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!/[一-鿿]/.test(l)) return;
        // 注释形态豁免：整行注释（// /* * <!--）或行尾注释（代码后跟 // /*）
        const code = l
          .replace(/^\s*\/\/.*$/, '')
          .replace(/^\s*\/\*[\s\S]*?\*\/\s*$/, '')
          .replace(/^\s*\*.*$/, '')
          .replace(/^\s*<!--.*-->$/, '')
          .replace(/(\/\/|\/\*|<!--)[\s\S]*$/, '')
          .replace(/\/\*[\s\S]*?\*\//g, '');
        if (/[一-鿿]/.test(code) && !ENDONYM_OK.test(l)) offenders.push(path.relative(H5, p).replace(/\\/g, '/') + ':' + (i + 1));
      });
    }
  };
  for (const r of roots) walk(path.join(H5, r));
  assert.deepStrictEqual(offenders, [], '用户可见中文清零（现：' + offenders.slice(0, 8).join(', ') + '）');
});
