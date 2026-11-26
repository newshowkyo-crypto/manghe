// LOOP-K N27（G-83）：扫描器入库测试。
// ① scanApi 对真实 src/api 命中数为 0；② 词法夹具双向自测——每种字符串形态的中文必须报出、
//    注释/英文/日志调用/正则字面量/除号必须不报（含「正则之后出现的中文串仍必须报出」）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { scanSource, scanApi } = require('../scripts/scan-user-msg');

const FIXTURES = path.join(__dirname, 'fixtures', 'user-msg');

test('N27 ① scanApi：运行时代码（routes/lib/services/middleware/config/index.js）中文命中数为 0', () => {
  const root = path.resolve(__dirname, '..');
  const results = scanApi(root);
  const total = results.reduce((acc, r) => acc + r.hits.length, 0);
  assert.strictEqual(total, 0, 'hits 应为 0，实际：' + JSON.stringify(results.slice(0, 5)));
});

// 每个夹具文件：应报行号列表 / 不报行号列表，写在同名的 .expect.json 里
function loadFixture(name) {
  const src = fs.readFileSync(path.join(FIXTURES, name + '.js'), 'utf8');
  const expect = JSON.parse(fs.readFileSync(path.join(FIXTURES, name + '.expect.json'), 'utf8'));
  return { src, expect };
}

function checkFixture(name) {
  const { src, expect } = loadFixture(name);
  const hits = scanSource(src);
  const hitLines = [...new Set(hits.map((h) => h.line))].sort((a, b) => a - b);
  assert.deepStrictEqual(
    hitLines,
    [...expect.mustHit].sort((a, b) => a - b),
    `${name}: 应报行 ${JSON.stringify(expect.mustHit)}，实际报行 ${JSON.stringify(hitLines)}；明细 ${JSON.stringify(hits)}`
  );
}

test('N27 ② 夹具 sq：单引号中文必须报出', () => checkFixture('sq'));
test('N27 ② 夹具 dq：含转义引号的双引号中文必须报出', () => checkFixture('dq'));
test('N27 ② 夹具 tpl：跨行模板与嵌套 ${} 内的中文必须报出', () => checkFixture('tpl'));
test('N27 ② 夹具 regex：/[/\"]/、/\\/\\// 之后的中文串仍必须报出；正则字面量里的中文与除号不报', () => checkFixture('regex'));
test('N27 ② 夹具 log：console/logger/log 的单行、多行与模板参数不报', () => checkFixture('log'));
test('N27 ② 夹具 comment：行注释、块注释、字符串里的 // 不报；注释后的真串报出', () => checkFixture('comment'));
test('N27 ② 夹具 punct：中文标点与全角字符必须报出', () => checkFixture('punct'));
test('N27 ② 夹具 multi：一行多个字符串之一含中文、英文消息不报', () => checkFixture('multi'));
