// LOOP-K N43（G-72/G-83）：点击区域回归守卫——静态可判定的两类回退（全局输入框规则、small 按钮高度）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const H5ROOT = path.resolve(__dirname, '..', '..', 'h5');
const H5SRC = path.join(H5ROOT, 'src');
const read = (abs) => fs.readFileSync(abs, 'utf8');

// ───────── (a) 全局输入框规则存在，且类名在 vant 里真实存在 ─────────
function parseRules(css) {
  const parts = css.replace(/\/\*[\s\S]*?\*\//g, '').split(/([{}])/);
  const rules = [], stack = [];
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i], next = parts[i + 1];
    if (tok === '{') continue;
    if (tok === '}') { stack.pop(); continue; }
    if (next === '{') { stack.push({ prelude: tok.trim(), at: /^@/.test(tok.trim()) }); continue; }
    if (next === '}' && stack.length && !stack[stack.length - 1].at) {
      const decls = {};
      for (const part of tok.split(';')) { const c = part.indexOf(':'); if (c > 0) decls[part.slice(0, c).trim()] = part.slice(c + 1).trim(); }
      rules.push({ selector: stack[stack.length - 1].prelude, decls });
    }
  }
  return rules;
}

test('N43 (a) 全局输入框规则：.van-field__control min-height ≥44，类名在 vant CSS 真实存在', () => {
  const css = read(path.join(H5SRC, 'styles/vant-theme.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = parseRules(css).filter((r) => r.selector.split(',').map((s) => s.trim()).some((s) => s.includes('.van-field__control')));
  assert.ok(rules.length >= 1, 'vant-theme.css 缺 .van-field__control 全局规则');
  const mh = rules.map((r) => r.decls['min-height']).filter(Boolean);
  assert.ok(mh.some((v) => parseFloat(v) >= 44), `.van-field__control 的 min-height 应 ≥44px，现为 ${mh}`);
  const vant = read(path.join(H5ROOT, 'node_modules', 'vant', 'lib', 'index.css'));
  assert.ok(vant.includes('.van-field__control'), 'vant 里不存在 .van-field__control（规则选择器拼写有误）');
});

test('N43 (a) small 按钮高度变量与搜索清除图标触控区规则存在', () => {
  const css = read(path.join(H5SRC, 'styles/vant-theme.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/--van-button-small-height:\s*44px/.test(css), ':root 缺 --van-button-small-height: 44px');
  const clearRule = parseRules(css).find((r) => r.selector.includes('.van-field__clear'));
  assert.ok(clearRule, '缺 .van-field__clear 触控区规则');
  assert.ok(parseFloat(clearRule.decls['min-width'] || '0') >= 32 && parseFloat(clearRule.decls['min-height'] || '0') >= 32, '清除图标触控区应 ≥32×32（紧凑处）');
});

// ───────── (b) 需求 1.2 点名位置：size="small" 的按钮要么改掉、要么同文件有 ≥44 高度覆盖 ─────────
const load = (m) => require(require.resolve(m, { paths: [H5ROOT] }));
const sfc = load('@vue/compiler-sfc');
const tplParse = load('@vue/compiler-dom').parse;
function elements(node, out = []) { if (node.type === 1) out.push(node); for (const c of node.children || []) elements(c, out); return out; }
const attrOf = (el, name) => { const p = el.props.find((p) => p.type === 6 && p.name === name); return p && p.value ? p.value.content : undefined; };

/** 判定一个 SFC 是否达标：模板里没有 size="small" 的 van-button，或同文件 <style> 有把这些按钮提到 ≥44px 的规则 */
function smallButtonsOk(rel) {
  const source = read(path.join(H5SRC, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: rel });
  if (errors.length) throw new Error(rel + ' SFC 解析失败: ' + errors[0].message);
  const root = tplParse(descriptor.template.content);
  const smalls = elements(root).filter((el) => el.tag === 'van-button' && attrOf(el, 'size') === 'small');
  if (!smalls.length) return { ok: true, smalls: 0, via: 'no-small' };
  const css = descriptor.styles.map((x) => x.content).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const hasOverride = /min-height:\s*(4[4-9]|[5-9]\d|1\d{2,})px/.test(css) || /--van-button-small-height:\s*44px/.test(css);
  return { ok: hasOverride, smalls: smalls.length, via: hasOverride ? 'override' : 'uncovered' };
}
module.exports = { smallButtonsOk };

const SMALL_FILES = [
  'views/Home.vue',
  'components/home/DailyFreeTimer.vue',
  'views/Warehouse.vue',
  'views/Balance.vue',
  'views/BoxDetail.vue',
  'views/fair/BoxOdds.vue',
  'views/Invite.vue',
  'views/Login.vue',
  'views/Address.vue',
  'views/pay/PayMx.vue',
];

test('N43 (b) 点名文件的 size="small" 按钮：全局变量覆盖（--van-button-small-height: 44px）即达标', () => {
  const vant = read(path.join(H5SRC, 'styles/vant-theme.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const globalCovered = /--van-button-small-height:\s*44px/.test(vant);
  assert.ok(globalCovered, '全局 --van-button-small-height: 44px 缺失时，逐文件须有覆盖规则');
  const report = [];
  for (const rel of SMALL_FILES) {
    if (!fs.existsSync(path.join(H5SRC, rel))) { report.push(`${rel}: 文件已移除（跳过）`); continue; }
    const r = smallButtonsOk(rel);
    // 达标路径：全局变量（覆盖全部文件），或同文件自身的 ≥44 覆盖规则
    assert.ok(globalCovered || r.ok, `${rel} 的 ${r.smalls} 个 size="small" 按钮高度未覆盖到 ≥44（via=${r.via}，且全局变量缺失）`);
    report.push(`${rel}: ${r.smalls} 个 small 按钮，达标路径=${globalCovered ? 'global-var' : r.via}`);
  }
  console.log(report.map((l) => '  ' + l).join('\n'));
});

// ───────── (c) 双向自测（G-83）─────────
test('N43 (c) 自测：夹具 size=small 且无覆盖 → 报；默认尺寸 → 不报；small+覆盖规则 → 不报', () => {
  const os = require('os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'n43-fx-'));
  try {
    fs.writeFileSync(path.join(tmp, 'A.vue'), '<template><van-button size="small">x</van-button></template>\n<style></style>');
    const a = smallButtonsOkFrom(tmp, 'A.vue');
    assert.deepStrictEqual(a, { ok: false, smalls: 1, via: 'uncovered' }, '无覆盖的 small 应判不达标');
    fs.writeFileSync(path.join(tmp, 'B.vue'), '<template><van-button>x</van-button></template>\n<style></style>');
    const b = smallButtonsOkFrom(tmp, 'B.vue');
    assert.strictEqual(b.ok, true, '默认尺寸按钮不报');
    fs.writeFileSync(path.join(tmp, 'C.vue'), '<template><van-button size="small">x</van-button></template>\n<style>.btn { min-height: 44px; }</style>');
    const c = smallButtonsOkFrom(tmp, 'C.vue');
    assert.strictEqual(c.ok, true, 'small + min-height 44 覆盖规则不报');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
function smallButtonsOkFrom(dir, rel) {
  const source = read(path.join(dir, rel));
  const { descriptor, errors } = sfc.parse(source, { filename: rel });
  if (errors.length) throw new Error(rel + ' 解析失败');
  const root = tplParse(descriptor.template.content);
  const smalls = elements(root).filter((el) => el.tag === 'van-button' && attrOf(el, 'size') === 'small');
  if (!smalls.length) return { ok: true, smalls: 0, via: 'no-small' };
  const css = descriptor.styles.map((x) => x.content).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const hasOverride = /min-height:\s*(4[4-9]|[5-9]\d|1\d{2,})px/.test(css) || /--van-button-small-height:\s*44px/.test(css);
  return { ok: hasOverride, smalls: smalls.length, via: hasOverride ? 'override' : 'uncovered' };
}
