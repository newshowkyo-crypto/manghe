// LOOP-K N37（G-76）：中奖音效 —— WAV 格式合规、合计 <200KB、--out 逐字节可复现；FairOpen.vue 行为（静音记忆、静默失败）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const BASE = path.resolve(__dirname, '..', '..', '..');
const H5ROOT = path.join(BASE, 'src', 'h5');
const H5SRC = path.join(H5ROOT, 'src');
const API = path.resolve(__dirname, '..');
const read = (abs) => fs.readFileSync(abs, 'utf8');
const AUDIO_DIR = path.join(H5ROOT, 'public', 'assets', 'audio');

// ───────── (a) 文件 ─────────
test('N37 (a) win.wav：RIFF/WAVE、PCM 16 位单声道、时长 ≤1 秒；目录合计 <200KB；--out 逐字节相同', () => {
  const buf = fs.readFileSync(path.join(AUDIO_DIR, 'win.wav'));
  assert.strictEqual(buf.toString('latin1', 0, 4), 'RIFF', '缺 RIFF 头');
  assert.strictEqual(buf.toString('latin1', 8, 12), 'WAVE', '缺 WAVE 标');
  assert.strictEqual(buf.readUInt16LE(20), 1, '格式应为 PCM(1)');
  assert.strictEqual(buf.readUInt16LE(22), 1, '应为单声道');
  assert.strictEqual(buf.readUInt16LE(34), 16, '应为 16 位');
  const rate = buf.readUInt32LE(24);
  const seconds = buf.readUInt32LE(40) / (rate * buf.readUInt16LE(22) * buf.readUInt16LE(34) / 8);
  assert.ok(seconds <= 1.0, `时长 ${seconds.toFixed(3)}s 超过 1 秒`);
  const wavs = fs.readdirSync(AUDIO_DIR).filter((f) => /\.wav$/i.test(f));
  assert.deepStrictEqual(wavs, ['win.wav'], 'audio 目录应只有 win.wav（4 个上游 wav 已删）');
  const total = wavs.reduce((n, f) => n + fs.statSync(path.join(AUDIO_DIR, f)).size, 0);
  assert.ok(total < 200 * 1024, `音频合计 ${total} 字节 ≥ 200KB`);
  // --out 复现
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n37-audio-'));
  try {
    const { execFileSync } = require('child_process');
    execFileSync(process.execPath, [path.join(API, 'scripts', 'gen-audio.js'), '--out', out], { stdio: 'pipe' });
    assert.ok(fs.readFileSync(path.join(out, 'h5', 'public', 'assets', 'audio', 'win.wav')).equals(buf), '--out 产物与仓库内不一致');
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('N37 (a) howler.min.js 已删（FairOpen 不再加载）', () => {
  assert.ok(!fs.existsSync(path.join(H5ROOT, 'public', 'static', 'vendor', 'howler.min.js')), 'howler.min.js 仍存在');
  // 源码不得残留 howler 的加载或 Howl 调用（N37 注释里的「不再加载 howler」说明文字不算引用）
  const src = read(path.join(H5SRC, 'views/fair/FairOpen.vue'));
  assert.ok(!/howler\.min\.js|new\s+window\.Howl|window\.Howl\s*=|src\s*=\s*['"]\/static\/vendor\/howler/.test(src), 'FairOpen.vue 仍引用 howler');
});

// ───────── (b) 行为：装载真实 FairOpen.vue ─────────
const load = (m) => require(require.resolve(m, { paths: [H5ROOT] }));
const sfc = load('@vue/compiler-sfc');
const babelParse = load('@babel/parser').parse;
const BABEL = { sourceType: 'module', plugins: ['importMeta', 'topLevelAwait', 'classProperties', 'optionalChaining', 'nullishCoalescingOperator'] };
const settle = () => new Promise((r) => setImmediate(r));
function evalModule(code, stubs = {}, metaEnv = {}) {
  const ast = babelParse(code, BABEL);
  const edits = []; const named = new Map(); let hasDefault = false;
  const walk = (node, cb) => { if (!node || typeof node.type !== 'string') return; cb(node); for (const k of Object.keys(node)) { if (k === 'loc' || k === 'range' || k === 'extra' || k === 'comments') continue; const v = node[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, cb)); else if (v && typeof v.type === 'string') walk(v, cb); } };
  for (const n of ast.program.body) {
    if (n.type === 'ImportDeclaration') { const mod = JSON.stringify(n.source.value); const decls = n.specifiers.map((sp) => (sp.type === 'ImportNamespaceSpecifier' ? `const ${sp.local.name} = __stub(${mod});` : sp.type === 'ImportDefaultSpecifier' ? `const ${sp.local.name} = __stub(${mod}).default;` : `const ${sp.local.name} = __stub(${mod})[${JSON.stringify(sp.imported.name)}];`)); edits.push([n.start, n.end, decls.join(' ')]); }
    else if (n.type === 'ExportDefaultDeclaration') { hasDefault = true; edits.push([n.start, n.declaration.start, 'const __default = ']); }
    else if (n.type === 'ExportNamedDeclaration') { const d = n.declaration; if (d) { edits.push([n.start, d.start, '']); if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') named.set(v.id.name, v.id.name); } }
  }
  walk(ast, (n) => { if (n.type === 'MetaProperty' && n.meta.name === 'import') edits.push([n.start, n.end, '__importMeta']); });
  let body = code;
  for (const [s, e, text] of edits.sort((a, b) => b[0] - a[0])) body = body.slice(0, s) + text + body.slice(e);
  body += '\n;return { ' + [...named].map(([k, v]) => `${JSON.stringify(k)}: ${v}`).concat([`default: ${hasDefault ? '__default' : 'undefined'}`]).join(', ') + ' }';
  return new Function('__stub', '__importMeta', body)((m) => stubs[m], { env: metaEnv });
}
/** 记录型 Audio 桩：构造与 play() 调用都记录；play 返回由用例控制 */
function audioFake(opts = {}) {
  const instances = [];
  class AudioStub {
    constructor(src) { this.src = src; this.playCalls = 0; instances.push(this); }
    play() { this.playCalls++; return opts.rejectPlay ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve(); }
  }
  return { AudioStub, instances };
}
function storageFake(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
/** 挂载 Options API 组件并真实执行 mounted；返回组件实例 */
async function mountFairOpen({ storage, audio, sessionStorageContent = null }) {
  const vue = load('vue');
  const { createRenderer, h, ref } = load('@vue/runtime-core');
  const source = read(path.join(H5SRC, 'views/fair/FairOpen.vue'));
  const { descriptor, errors } = sfc.parse(source, { filename: 'FairOpen.vue' });
  assert.ok(!errors.length, 'SFC 解析失败');
  const comp = evalModule(descriptor.script.content, {
    '../../utils/api': { default: { get: async () => ({ code: 200, data: null }), post: async () => ({ code: 200, data: null }) }, userFacingMsg: (m) => m },
    vant: { showToast: () => {} },
    '../../utils/money': { fmtMinor: (c) => String(c) },
  }).default;

  const inner = ref(null);
  const noopRenderer = createRenderer({ insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null, querySelector() {}, setScopeId() {}, insertStaticContent() {}, createElement: (tag) => ({ tag }), createText: (text) => ({ text }), createComment: (text) => ({ text }) });
  const app = noopRenderer.createApp({ render: () => h({ ...comp, render: () => null }, { ref: inner }) });
  const warnings = [];
  app.config.warnHandler = (msg) => warnings.push(msg);
  app.config.errorHandler = (err, _i, info) => warnings.push(info + ': ' + err);
  app.mount({});
  await settle();
  await settle();
  return { vm: inner.value, warnings };
}
/** 为一个用例安装假浏览器环境；返回 restore */
function installBrowser({ storage, audioCtor, sessionStorageContent = null }) {
  const saved = new Map();
  const session = storageFake(sessionStorageContent || {});
  const fakes = {
    localStorage: storage, sessionStorage: session, Audio: audioCtor,
    // celebrate() 的彩带段需要 document/window；给最小桩让 try 块走完、且脚本 onload/onerror 不会被触发
    document: { createElement: (tag) => ({ tag, style: {}, appendChild() {} }), body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null },
    window: {},
  };
  for (const [k, v] of Object.entries(fakes)) { saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false }); }
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}
function foPack() { return JSON.parse(read(path.join(H5SRC, 'locales/es-MX.json'))).fo; }

test('N37 (b)① 没有 mx_open_result 时不创建 Audio', async () => {
  const audio = audioFake();
  const storage = storageFake({});
  const restore = installBrowser({ storage, audioCtor: audio.AudioStub });
  try {
    const { warnings } = await mountFairOpen({ storage, audio });
    assert.strictEqual(audio.instances.length, 0, `不应创建 Audio，实际 ${audio.instances.length}`);
    assert.deepStrictEqual(warnings, []);
  } finally { restore(); }
});

test('N37 (b)② 有结果且未静音：创建一个 Audio，地址 /assets/audio/win.wav，play() 一次', async () => {
  const audio = audioFake();
  const storage = storageFake({});
  const restore = installBrowser({
    storage, audioCtor: audio.AudioStub,
    sessionStorageContent: { mx_open_result: JSON.stringify({ box_id: 8001, spent: 9900, results: [{ open_id: 1, goods_name: 'Premio', value_cents: 100, guaranteed: false }] }) },
  });
  try {
    await mountFairOpen({ storage, audio });
    await settle();
    assert.strictEqual(audio.instances.length, 1, `应创建 1 个 Audio，实际 ${audio.instances.length}`);
    assert.strictEqual(audio.instances[0].src, '/assets/audio/win.wav');
    assert.strictEqual(audio.instances[0].playCalls, 1, 'play() 应被调用一次');
  } finally { restore(); }
});

test('N37 (b)③ fo_muted=1 时不创建 Audio', async () => {
  const audio = audioFake();
  const storage = storageFake({ fo_muted: '1' });
  const restore = installBrowser({ storage, audioCtor: audio.AudioStub, sessionStorageContent: { mx_open_result: JSON.stringify({ box_id: 8001, spent: 9900, results: [{ open_id: 1, goods_name: 'P', value_cents: 1, guaranteed: false }] }) } });
  try {
    await mountFairOpen({ storage, audio });
    await settle();
    assert.strictEqual(audio.instances.length, 0, '静音时不应创建 Audio');
  } finally { restore(); }
});

test('N37 (b)④ play() 返回拒绝时不向外抛出（静默）', async () => {
  const audio = audioFake({ rejectPlay: true });
  const storage = storageFake({});
  const restore = installBrowser({ storage, audioCtor: audio.AudioStub, sessionStorageContent: { mx_open_result: JSON.stringify({ box_id: 8001, spent: 9900, results: [{ open_id: 1, goods_name: 'P', value_cents: 1, guaranteed: false }] }) } });
  try {
    const { warnings } = await mountFairOpen({ storage, audio });
    await settle(); await settle(); await settle();
    const unhandled = warnings.filter((w) => /play|Audio/i.test(w));
    assert.deepStrictEqual(unhandled, [], `play() 拒绝被当成错误上抛：${unhandled.join(' | ')}`);
  } finally { restore(); }
});

test('N37 (b)⑤ 点击开关写 fo_muted 并切换状态；再点写 0', async () => {
  const audio = audioFake();
  const storage = storageFake({});
  const restore = installBrowser({ storage, audioCtor: audio.AudioStub });
  try {
    const { vm } = await mountFairOpen({ storage, audio });
    assert.strictEqual(vm.muted, false, '缺省开启');
    vm.toggleMute();
    assert.strictEqual(vm.muted, true);
    assert.strictEqual(storage.map.get('fo_muted'), '1', '静音应写 1');
    vm.toggleMute();
    assert.strictEqual(vm.muted, false);
    assert.strictEqual(storage.map.get('fo_muted'), '0', '取消静音应写 0');
  } finally { restore(); }
});

test('N37 (b)⑥ 两种状态的 aria-label 分别是 fo.mute / fo.unmute 的文案', () => {
  const fo = foPack();
  assert.strictEqual(fo.mute, 'Silenciar sonido');
  assert.strictEqual(fo.unmute, 'Activar sonido');
  const tpl = sfc.parse(read(path.join(H5SRC, 'views/fair/FairOpen.vue')), { filename: 'FairOpen.vue' }).descriptor.template.content;
  assert.ok(tpl.includes(":aria-label=\"$t(muted ? 'fo.unmute' : 'fo.mute')\""), 'aria-label 未随状态切换');
  assert.ok(tpl.includes(':aria-pressed='), '缺 aria-pressed');
  assert.ok(tpl.includes('name="volume-o"'), '开启态应用 van-icon volume-o');
  assert.ok(/<svg[^>]*viewBox="0 0 24 24"/.test(tpl), '静音态应用内联 SVG（喇叭加斜线）');
  // es-419 与 en-US 的键值（G-04 三包齐备）
  assert.strictEqual(JSON.parse(read(path.join(H5SRC, 'locales/en-US.json'))).fo.mute, 'Mute sound');
  assert.strictEqual(JSON.parse(read(path.join(H5SRC, 'locales/en-US.json'))).fo.unmute, 'Enable sound');
  assert.strictEqual(JSON.parse(read(path.join(H5SRC, 'locales/es-419.json'))).fo.mute, 'Silenciar sonido');
});
