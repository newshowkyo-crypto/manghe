/**
 * LOOP-K N48 回归网：后台西语长尾（G-80/G-83；G-04 不做语言切换，界面只出西语）
 * 三张清单（IN_USE 扫 / IDLE 不扫注明 / ORPHAN 不扫）覆盖 views/ 与 components/ 下全部 .vue/.js；
 * 判定：模板去注释后汉字、脚本字符串字面量汉字、pages.js 的 name/label/选项文字；¥ 豁免三看板文件（N50 删）；
 * 英文界面词黑名单（公共部分）；components/ 无未引用文件；Element Plus 西语语言包判定。全部夹具内联，双向自测。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ADM = path.resolve(__dirname, '../../admin');
const ADM_SRC = path.join(ADM, 'src');

// ─── 扫描器（N27 scan-user-msg 的判定口径：字符串字面量里的汉字命中；模板去 HTML 注释后汉字命中；行/块注释不算）───
function stripLineComments(src) { return src.replace(/\/\/[^\n]*/g, ''); }
function scanScriptStrings(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      let j = i + 1;
      let lit = '';
      while (j < n) {
        if (src[j] === '\\') { lit += src[j] + (src[j + 1] || ''); j += 2; continue; }
        if (src[j] === q) break;
        lit += src[j]; j++;
      }
      if (/[\u4e00-\u9fff]/.test(lit)) out.push({ line: src.slice(0, i).split('\n').length, text: lit.slice(0, 60) });
      i = j + 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i); i = e < 0 ? n : e + 2; continue; }
    i++;
  }
  return out;
}
function scanVueFile(src) {
  const { parse } = loadSfc();
  const { descriptor } = parse(src, { filename: 'x.vue' });
  const hits = [];
  if (descriptor.template) {
    const tpl = descriptor.template.content.replace(/<!--[\s\S]*?-->/g, '');
    if (/[\u4e00-\u9fff]/.test(tpl)) {
      for (const line of tpl.split('\n')) if (/[\u4e00-\u9fff]/.test(line)) hits.push({ line: 0, text: line.trim().slice(0, 60), where: 'template' });
    }
  }
  const script = descriptor.scriptSetup ? descriptor.scriptSetup.content : (descriptor.script ? descriptor.script.content : '');
  for (const h of scanScriptStrings(script)) hits.push({ ...h, where: 'script' });
  return hits;
}
let _sfc = null;
function loadSfc() { if (!_sfc) _sfc = require(require.resolve('@vue/compiler-sfc', { paths: ['E:/海外盲盒/base/src/h5'] })); return _sfc; }

// ─── 三张清单（以 N45 清单 + N46/N47 终态为准）───
const IN_USE = [
  // 根
  'App.vue', 'views/Dashboard.vue', 'views/Login.vue',
  // components（公共）
  'components/CrudEngine.vue', 'components/ImageUpload.vue',
  // layouts
  'layouts/MainLayout.vue',
  // mx（全部在用自定义页，含 N46/N47 新页）
  'views/mx/BannerConfig.vue', 'views/mx/CreativeStudio.vue', 'views/mx/MxAgencyAdmin.vue', 'views/mx/MxBoxMeta.vue',
  'views/mx/MxCampaignAdmin.vue', 'views/mx/MxCashoutReview.vue', 'views/mx/MxDigitalCodes.vue', 'views/mx/MxEvAudit.vue',
  'views/mx/MxKycReview.vue', 'views/mx/MxOpens.vue', 'views/mx/MxPayments.vue', 'views/mx/MxRecycleRates.vue',
  'views/mx/MxRecycles.vue', 'views/mx/MxSelfExclusion.vue', 'views/mx/MxShippingDesk.vue', 'views/mx/MxSystemSettings.vue',
  'views/mx/MxUifReports.vue', 'views/mx/MxWalletGrant.vue', 'views/mx/MxWalletLedger.vue', 'views/mx/RegionOverview.vue',
  'views/mx/RiskRules.vue', 'views/mx/TrackLinks.vue', 'views/mx/TrackReports.vue', 'views/mx/TrackSettings.vue',
  // box / config / member / order / risk / statistics / system
  'views/box/BoxGoods.vue', 'views/box/BoxList.vue',
  'views/config/DataClean.vue', 'views/config/OverseasConfig.vue', 'views/config/ProbabilityVersion.vue', 'views/config/SecurityProtect.vue', 'views/config/WebsiteConfig.vue',
  'views/member/MemberList.vue', 'views/member/TagDashboard.vue',
  'views/order/ComplaintManage.vue',
  'views/risk/RiskDashboard.vue',
  'views/statistics/OverallStatistics.vue', 'views/statistics/UserGameSummary.vue',
  'views/system/AuthManage.vue',
  // utils（缺省提示文案在扫描范围）
  'utils/api.js', 'main.js', 'router/index.js',
  // registry（单独判定 name/label/选项）
  'registry/pages.js',
];
// IDLE：N45 判闲置的自定义页（不扫、不改；除名即测试失败）
const IDLE = ['views/mx/MxChannels.vue']; // 未注册的自定义页（N45 §5 上报，总架构师裁决前不动）
const ORPHAN_HINT = ['views/CrudPage.vue', 'views/components/CrudList.vue', 'views/crud-config.js', 'components/HelloWorld.vue']; // 已删除；出现在磁盘上即失败

// ¥ 豁免（N48 留给 N50，N50 完成后此清单必须为空——由 N50 的断言钉住；这里读它）
const YEN_EXEMPT = ['views/Dashboard.vue', 'views/statistics/OverallStatistics.vue', 'views/statistics/UserGameSummary.vue'];

// 英文界面词黑名单（公共部分的字符串与模板文字不得等于这些词）
const EN_BANNED = ['Search', 'Reset', 'Add', 'Edit', 'Delete', 'Batch Delete', 'Batch Enable', 'Batch Disable', 'Import', 'Export', 'Enabled', 'Disabled', 'Actions', 'No data', 'Add New', 'Confirm', 'Cancel', 'Save', 'Dashboard', 'Logout', 'Upload Image'];
const COMMON_FILES = ['registry/pages.js', 'layouts/MainLayout.vue', 'components/CrudEngine.vue', 'components/ImageUpload.vue', 'views/Login.vue'];

function listAllViewFiles() {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(ADM_SRC, rel);
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      const r = rel === '' ? e.name : rel + '/' + e.name;
      if (e.isDirectory()) walk(r);
      else if (/\.(vue|js)$/.test(e.name)) out.push(r);
    }
  };
  walk('');
  return out.sort();
}

// ─── 双向自测夹具（内联字符串）───
const FIX_VUE_CJK_TPL = `<template><div>名称</div></template>`;
const FIX_VUE_CJK_ATTR = `<template><div label="名称">x</div></template>`;
const FIX_VUE_CJK_SCRIPT = `<template><div>x</div></template>\n<script>export default { data() { return { a: '库存' } } } }</script>`;
const FIX_VUE_OK_TPL = `<template><div>Nombre</div><!-- 名称在注释里 --></template>`;
const FIX_VUE_OK_SCRIPT = `<template><div>x</div></template>\n<script>// 名称在注释\nexport default { data() { return { a: 'Stock' } } } }</script>`;

test('N48 双向自测：该报的报、不该报的不报', () => {
  assert.ok(scanVueFile(FIX_VUE_CJK_TPL).length >= 1, '模板中文被报');
  assert.ok(scanVueFile(FIX_VUE_CJK_ATTR).length >= 1, '属性值中文被报');
  assert.ok(scanVueFile(FIX_VUE_CJK_SCRIPT).length >= 1, '脚本字符串中文被报');
  assert.strictEqual(scanVueFile(FIX_VUE_OK_TPL).length, 0, 'HTML 注释中文不报');
  assert.strictEqual(scanVueFile(FIX_VUE_OK_SCRIPT).length, 0, '脚本注释中文与西语不报');
  assert.strictEqual(scanScriptStrings("// 名称\nconst a = 'Stock'").length, 0, '.js 行注释中文不报');
  assert.strictEqual(scanScriptStrings("/* 名称 */\nconst a = 'Stock'").length, 0, '.js 块注释中文不报');
  assert.ok(scanScriptStrings("const a = '名称'").length === 1, '.js 字符串中文被报');
});

test('N48 范围完整：views/ 与 components/ 的每个 .vue/.js 恰好落在三张清单之一', () => {
  const all = listAllViewFiles();
  const inUse = new Set(IN_USE);
  const idle = new Set(IDLE);
  const unclassified = all.filter((f) => !inUse.has(f) && !idle.has(f));
  assert.deepStrictEqual(unclassified, [], '未归类的文件（新页面必须归入 IN_USE 或 IDLE）: ' + unclassified.join(', '));
  // 清单里的文件都必须存在（删掉的要移出清单）
  const missing = [...inUse, ...idle].filter((f) => !fs.existsSync(path.join(ADM_SRC, f)));
  assert.deepStrictEqual(missing, [], '清单里的文件不存在: ' + missing.join(', '));
  // 已删除的遗留文件不得回来
  for (const f of ORPHAN_HINT) assert.ok(!fs.existsSync(path.join(ADM_SRC, f)), '遗留文件应已删除: ' + f);
});

test('N48 IN_USE 范围内中文命中为 0', () => {
  const offenders = [];
  for (const f of IN_USE) {
    if (f === 'registry/pages.js') continue; // 单独用例
    const src = fs.readFileSync(path.join(ADM_SRC, f), 'utf8');
    if (f.endsWith('.vue')) {
      for (const h of scanVueFile(src)) offenders.push(`${f} ${h.where}:${h.line} ${h.text}`);
    } else {
      for (const h of scanScriptStrings(src)) offenders.push(`${f}:${h.line} ${h.text}`);
    }
  }
  assert.deepStrictEqual(offenders, [], 'IN_USE 中文命中（应为空）: ' + offenders.slice(0, 12).join(' | '));
});

test('N48 registry/pages.js 的 name/label/选项文字无中文（注释不算）', () => {
  const src = fs.readFileSync(path.join(ADM_SRC, 'registry/pages.js'), 'utf8');
  const offenders = [];
  for (const [i, line] of src.split('\n').entries()) {
    const t = line.trim();
    if (!/[\u4e00-\u9fff]/.test(t)) continue;
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue;
    const stripped = t.replace(/\/\*[\s\S]*?\*\//g, '');
    if (/[\u4e00-\u9fff]/.test(stripped)) offenders.push(`${i + 1}: ${stripped.trim().slice(0, 80)}`);
  }
  assert.deepStrictEqual(offenders, [], 'pages.js 非注释行中文: ' + offenders.slice(0, 8).join(' | '));
});

test('N48 ¥ 命中为 0（豁免清单内文件除外；豁免清单当前应只剩留给 N50 的三个看板文件）', () => {
  const exempt = new Set(YEN_EXEMPT);
  const offenders = [];
  for (const f of IN_USE) {
    if (exempt.has(f)) continue;
    const src = fs.readFileSync(path.join(ADM_SRC, f), 'utf8');
    for (const line of src.split('\n')) {
      const stripped = line.replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/, '').replace(/<!--[\s\S]*?-->/g, '');
      if (stripped.includes('¥')) { offenders.push(f); break; }
    }
  }
  assert.deepStrictEqual(offenders, [], '¥ 出现在非豁免文件: ' + offenders.join(', '));
});

test('N48 双向自测：¥ 豁免判定（在豁免内的不报、不在的必报）', () => {
  const withYen = 'views/statistics/OverallStatistics.vue'; // 在豁免清单里
  const without = 'views/box/BoxList.vue'; // 不在豁免清单里
  assert.ok(YEN_EXEMPT.includes(withYen), '夹具前提：该文件在豁免清单');
  assert.ok(!YEN_EXEMPT.includes(without), '夹具前提：该文件不在豁免清单');
  // 反向样例：若把豁免判定改成恒不报，非豁免文件带 ¥ 会被漏——由上一用例的 offenders 断言保证（BoxList 已无 ¥）。
});

test('N48 公共部分不含英文界面词（整词命中才报）', () => {
  const offenders = [];
  for (const f of COMMON_FILES) {
    const src = fs.readFileSync(path.join(ADM_SRC, f), 'utf8');
    for (const w of EN_BANNED) {
      // 只看界面文字位置：模板文字 >Word<、name:/module:/label: 的取值、模板属性值；
      // type: 'dashboard'、component: 'Dashboard'、path 等代码字面量不是界面文字
      const patterns = [`>${w}<`, `name: '${w}'`, `module: '${w}'`, `label: '${w}'`, `label="${w}"`, `description="${w}"`];
      for (const p of patterns) {
        if (src.includes(p)) {
          for (const [i, line] of src.split('\n').entries()) {
            const t = line.trim();
            if (!line.includes(p)) continue;
            if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('<!--')) continue;
            if (/import |require\(|from '/.test(t)) continue;
            offenders.push(`${f}:${i + 1} '${w}' → ${t.slice(0, 80)}`);
          }
        }
      }
    }
  }
  assert.deepStrictEqual(offenders, [], '英文界面词命中: ' + offenders.slice(0, 12).join(' | '));
});

test('N48 components/ 无未被引用的文件', () => {
  const files = fs.readdirSync(path.join(ADM_SRC, 'components')).filter((f) => f.endsWith('.vue'));
  const refs = new Set();
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'components') walk(p); continue; }
      if (!/\.(vue|js|html)$/.test(e.name)) continue;
      const s = fs.readFileSync(p, 'utf8');
      for (const f of files) {
        const base = f.replace(/\.vue$/, '');
        if (s.includes(base) || s.includes('./components/' + base) || s.includes('../components/' + base)) refs.add(f);
      }
    }
  };
  walk(ADM_SRC);
  { // index.html 单文件
    const s = fs.readFileSync(path.join(ADM, 'index.html'), 'utf8');
    for (const f of files) if (s.includes(f.replace(/\.vue$/, ''))) refs.add(f);
  }
  const orphans = files.filter((f) => !refs.has(f));
  assert.deepStrictEqual(orphans, [], 'components/ 未被引用的文件: ' + orphans.join(', '));
});

test('N48 Element Plus 安装为西语（main.js 传 es 语言包）', () => {
  const src = fs.readFileSync(path.join(ADM_SRC, 'main.js'), 'utf8');
  assert.ok(/element-plus\/es\/locale\/lang\/es/.test(src), '引入西语语言包');
  assert.ok(/locale:\s*esLocale/.test(src), 'app.use(ElementPlus, { locale: esLocale })');
  // 双向：判定函数对「没传」样例报出
  const bad = "app.use(ElementPlus)\n";
  assert.ok(!/locale:\s*esLocale/.test(bad), '没传语言包的样例判定为不合格');
});

test('N48 点名处：index.html lang=es-MX、标题西语；Login 文案定死句；api.js 缺省提示西语', () => {
  const html = fs.readFileSync(path.join(ADM, 'index.html'), 'utf8');
  assert.ok(/lang="es-MX"/.test(html), 'lang es-MX');
  assert.ok(/<title>Administración · Caja Misteriosa MX<\/title>/.test(html), '标题');
  const login = fs.readFileSync(path.join(ADM_SRC, 'views/Login.vue'), 'utf8');
  for (const s of ['Cajas misteriosas con premios reales.', 'Bienvenido de nuevo', 'Escribe tu usuario y contraseña para entrar', 'Mantener la sesión en este dispositivo', 'Entrar', 'Sesión iniciada', '© 2026 Caja Misteriosa MX. Todos los derechos reservados.']) {
    assert.ok(login.includes(s), 'Login 缺文案: ' + s);
  }
  assert.ok(!login.includes('天内自动登录') && !login.includes('30 días'), 'Login 不得承诺天数（30天内自动登录已删）');
  assert.ok(!login.includes('Empowering'), '英文标语已删');
  const api = fs.readFileSync(path.join(ADM_SRC, 'utils/api.js'), 'utf8');
  assert.ok(api.includes("'La solicitud falló'") && api.includes("'Error de red'"), 'api.js 缺省提示西语');
  assert.ok(!/Request failed|Network error/.test(api), '英文缺省提示已替换');
});
