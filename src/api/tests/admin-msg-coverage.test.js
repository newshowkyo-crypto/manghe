/**
 * admin-msg-coverage.test.js — 后台专用接口的提示必须整体中文化。
 *
 * 挂在 /admin 下的路由文件 + 后台鉴权中间件 + 后台上传里的每个 msg 字面量，逐条过 adminMsgZh()
 * （动态模板把 ${...} 换成 1 再测），译后不得残留西语 / 英文单词。此前 366 条里有 159 条译后
 * 仍带西语（如 `ERR_BAD_ZIP: el CP debe ser 5 dígitos`），运营看不懂失败原因。
 * 新增后台提示时本用例会报出具体行：在 admin-msg-zh.js 补映射，或在 KEEP 里登记新的标识符。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const API_DIR = path.resolve(__dirname, '..');
const MSG_FILE = path.resolve(__dirname, '../../admin/src/utils/admin-msg-zh.js');

// 与 index.js 的 app.use('/admin', ...) 一一对应，外加后台鉴权中间件与后台图片上传
const ADMIN_SOURCES = [
  'routes/admin.js', 'routes/admin-mx.js', 'routes/admin-campaign.js', 'routes/admin-agency.js', 'routes/admin-track.js',
  'routes/admin-risk-mx.js', 'routes/admin-creative.js', 'routes/admin-config-center.js', 'routes/admin-infra.js',
  'routes/admin-assets.js', 'routes/goods-msrp.js', 'routes/admin-crud.js', 'routes/admin-operations.js',
  'middleware/admin-auth.js', 'routes/upload.js',
];

const MSG_RE = /\bmsg:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
const KEEP = new Set(('success http https json null undefined true false token admin mx html bps import export local host ' +
  'demo test prod dev data csv zip url uri sku status events banner nominal digital stock dropship firstopen whatsapp items').split(' '));

/** 只读 API_DIR 之下、且在 ADMIN_SOURCES 清单里的文件 */
function readSource(rel) {
  assert.ok(ADMIN_SOURCES.includes(rel), '不在清单里：' + rel);
  const file = path.resolve(API_DIR, rel);
  if (file !== API_DIR && !file.startsWith(API_DIR + path.sep)) throw new Error('后台源文件路径越界：' + rel);
  assert.ok(fs.existsSync(file), '后台源文件不存在：' + rel);
  return fs.readFileSync(file, 'utf8');
}

/** 译后是否残留外语：重音字母，或出现了既不是标识符、也不在白名单里的拉丁单词 */
function foreignWord(translated) {
  if (/[áéíóúñÁÉÍÓÚÑ¿¡]/.test(translated)) return '重音字母';
  for (const w of translated.match(/[A-Za-z][A-Za-z0-9_.]*/g) || []) {
    if (w.length < 2) continue; // 单个字母是 http(s) 这类写法里的部分
    if (/[_.\d]/.test(w)) continue; // 含下划线 / 点 / 数字的是标识符（member_id、mx.price_cents、content_b64）
    if (KEEP.has(w.toLowerCase())) continue;
    if (/^[A-Z]+$/.test(w)) continue; // 全大写缩写（ID、CSV、PEM）
    return w;
  }
  return '';
}

// 双向自测：该报的报、不该报的不报
test('残留判定：西语 / 英文单词报出，标识符与中文不报', () => {
  assert.strictEqual(foreignWord('邮编须为 5 位数字（G-30）'), '');
  assert.strictEqual(foreignWord('该表没有 status 字段。'), '');
  assert.strictEqual(foreignWord('缺少 request_id（最多 100 个字符）'), '');
  assert.strictEqual(foreignWord('content_b64 不是合法的 Base64'), '');
  assert.strictEqual(foreignWord('FirstOpen 是主转化事件'), '');
  assert.strictEqual(foreignWord('只支持 http(s) 链接'), '');
  assert.strictEqual(foreignWord('el CP debe ser 5 dígitos'), '重音字母');
  assert.strictEqual(foreignWord('记录不存在：Envio no encontrado'), 'Envio');
  assert.strictEqual(foreignWord('包裹无效: weight debe ser'), 'weight');
  assert.strictEqual(foreignWord('记录不存在: Envio no encontrado'), 'Envio');
});

test('后台专用接口的 msg 字面量译后不残留西语 / 英文单词', async () => {
  const { adminMsgZh } = await import(pathToFileURL(MSG_FILE).href);
  const offenders = [];
  let scanned = 0;
  for (const rel of ADMIN_SOURCES) {
    readSource(rel).split('\n').forEach((line, i) => {
      if (line.trim().startsWith('//')) return;
      for (const m of line.matchAll(MSG_RE)) {
        const raw = m[2].replace(/\\'/g, "'");
        const sample = raw.replace(/\$\{[^}]*\}/g, '1');
        const out = String(adminMsgZh(sample));
        scanned++;
        if (foreignWord(out)) offenders.push(`${rel}:${i + 1}  ${sample}  →  ${out}`);
      }
    });
  }
  assert.ok(scanned > 300, '扫描到的 msg 字面量数：' + scanned);
  assert.deepStrictEqual(offenders, [], '以下后台提示译后仍含外语，请在 admin-msg-zh.js 补映射：\n' + offenders.join('\n'));
});
