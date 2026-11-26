// LOOP-K N30（G-83）：禁词扫描入库。对象=种子导出的全部文档（DOCS；N31 的 FAQ/CAMPAIGN_RULES 存在则一并扫）标题与正文，
// 命中数必须为 0；双向自测——每个禁词各造一句含它的样例必须报出；合法样例必须不报。
const { test } = require('node:test');
const assert = require('node:assert');

const { findBannedWording, GROUPS, ALL_WORDS } = require('./helpers/banned-wording');
const seed = require('../scripts/seed-legal-docs');

const ALL_DOCS = [
  ...seed.DOCS,
  ...(seed.FAQ ? seed.FAQ.map((f) => ({ type: f.type, title: f.question, content: f.answer })) : []),
  ...(seed.CAMPAIGN_RULES ? seed.CAMPAIGN_RULES.map((r) => ({ type: r.campaign, title: r.title, content: r.content })) : []),
];

test('N30 ① 种子全部文档的标题与正文禁词命中数为 0', () => {
  assert.ok(ALL_DOCS.length >= 5, '至少五篇单篇文档：' + ALL_DOCS.length);
  for (const d of ALL_DOCS) {
    for (const field of ['title', 'content']) {
      const hits = findBannedWording(String(d[field] || ''));
      assert.deepStrictEqual(hits, [], `${d.type}.${field} 命中：${JSON.stringify(hits)}`);
    }
  }
});

test('N30 ② 双向自测：每个禁词造句必须报出', () => {
  for (const word of ALL_WORDS) {
    const sample = 'Ejemplo con ' + word + ' dentro.';
    const hits = findBannedWording(sample);
    assert.ok(hits.length >= 1, `禁词「${word}」必须报出`);
    assert.ok(hits.some((h) => h.word === word));
  }
});

test('N30 ② 双向自测：合法样例必须不报', () => {
  const legal = [
    'Premios reales en cada caja misteriosa',
    'Probabilidades transparentes',
    'Garantía de servicio',
    'MX$200.00',
    'Autoexclusión y verificación de identidad',
    'Retiro por SPEI a tu CLABE',
  ];
  for (const s of legal) {
    assert.deepStrictEqual(findBannedWording(s), [], `合法样例不得报：${s} → ${JSON.stringify(findBannedWording(s))}`);
  }
});

test('N30 ② 组完整性：三组词表齐备', () => {
  assert.ok(GROUPS.gambling.length >= 10);
  assert.ok(GROUPS.profit.length >= 10);
  assert.ok(GROUPS.currency.length >= 6);
  assert.strictEqual(ALL_WORDS.length, GROUPS.gambling.length + GROUPS.profit.length + GROUPS.currency.length);
});
