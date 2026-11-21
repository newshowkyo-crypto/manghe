// fair-core 内核转译测试（任务卡 J04）
// 断言用例转译自 reference/fair-core/packages/fair-core/src/*.spec.ts（vitest → node:test）
// 固定向量与 spec 完全一致：审查方可用 Python hmac/hashlib 独立复算
const { test } = require('node:test');
const assert = require('node:assert');
const fair = require('../services/fair');

// ---- roll.spec.ts 固定向量（3 组）----
const VECTORS = [
  { serverSeed: 'server-seed-alpha', clientSeed: 'client-seed-001', nonce: 1, ticket: 52215558,
    commit: '09d012319a4c4398fdc06a09296a127064401abefd0084e37622e48e28678825' },
  { serverSeed: 'server-seed-beta', clientSeed: 'client-seed-002', nonce: 42, ticket: 75489286,
    commit: '37861dafa2ae7ad08a090e9c39f8fbcfe5b4ef38e173ed647d2ffb9b887a28de' },
  { serverSeed: 'server-seed-gamma', clientSeed: 'client-seed-003', nonce: 999999, ticket: 96636069,
    commit: 'cfa7d9c3a78d0334d648015325ba5f9cb9404bccf46f12cedb95e203eb6421ae' },
];

const FULL_COVERAGE = [
  { itemId: 'item-low', from: 1, to: 50000000 },
  { itemId: 'item-high', from: 50000001, to: 100000000 },
];

function expectErrorCode(action, code) {
  let caught;
  try { action(); } catch (e) { caught = e; }
  assert.ok(caught instanceof Error, `期望抛错 ${code}`);
  assert.strictEqual(caught.code, code);
  assert.ok(caught.message.includes(code));
}

test('computeTicket 三组固定向量（已知答案）', () => {
  for (const v of VECTORS) assert.strictEqual(fair.computeTicket(v), v.ticket);
});

test('commitServerSeed 固定向量', () => {
  for (const v of VECTORS) assert.strictEqual(fair.commitServerSeed(v.serverSeed), v.commit);
});

test('verifyRoll 一致/不一致', () => {
  for (const v of VECTORS) {
    assert.strictEqual(fair.verifyRoll(v, v.ticket), true);
    assert.strictEqual(fair.verifyRoll(v, v.ticket + 1), false);
  }
});

test('resolveItem 边界与错误码', () => {
  assert.strictEqual(fair.resolveItem(1, FULL_COVERAGE), 'item-low');
  assert.strictEqual(fair.resolveItem(100000000, FULL_COVERAGE), 'item-high');
  expectErrorCode(() => fair.resolveItem(100, [
    { itemId: 'a', from: 10, to: 20 }, { itemId: 'b', from: 20, to: 30 },
  ]), 'ERR_RANGE_OVERLAP');
  expectErrorCode(() => fair.resolveItem(55555555, [
    { itemId: 'a', from: 1, to: 100 }, { itemId: 'b', from: 101, to: 200 },
  ]), 'ERR_RANGE_MISS');
  expectErrorCode(() => fair.resolveItem(0, FULL_COVERAGE), 'ERR_TICKET_RANGE');
  expectErrorCode(() => fair.resolveItem(100000001, FULL_COVERAGE), 'ERR_TICKET_RANGE');
});

test('computeTicket 确定性（同输入同输出）', () => {
  for (const v of VECTORS) assert.strictEqual(fair.computeTicket(v), fair.computeTicket(v));
});

// ---- loot-table.spec.ts ----
function equalTwoItems() {
  return [
    { id: 'a', name: 'A', rarity: 'common', weight: 1, valueUsd: 10 },
    { id: 'b', name: 'B', rarity: 'rare', weight: 1, valueUsd: 20 },
  ];
}

test('buildRanges 等权两物品边界', () => {
  assert.deepStrictEqual(fair.buildRanges(equalTwoItems()), [
    { itemId: 'a', from: 1, to: 50000000 },
    { itemId: 'b', from: 50000001, to: 100000000 },
  ]);
});

test('buildRanges 空表/零权重抛错', () => {
  assert.throws(() => fair.buildRanges([]), /ERR_EMPTY_ITEMS/);
  assert.throws(() => fair.buildRanges([{ id: 'x', name: 'X', rarity: 'c', weight: 0, valueUsd: 1 }]), /ERR_BAD_WEIGHT/);
});

test('buildRanges 覆盖连续无重叠', () => {
  const items = [
    { id: 'a', name: 'A', rarity: 'c', weight: 3, valueUsd: 1 },
    { id: 'b', name: 'B', rarity: 'c', weight: 2, valueUsd: 2 },
    { id: 'c', name: 'C', rarity: 'c', weight: 5, valueUsd: 3 },
  ];
  const ranges = fair.buildRanges(items);
  assert.strictEqual(ranges[0].from, 1);
  assert.strictEqual(ranges[ranges.length - 1].to, 100000000);
  for (let i = 1; i < ranges.length; i++) {
    assert.strictEqual(ranges[i].from, ranges[i - 1].to + 1);
  }
});

test('computeOdds 等权与 2:5:3', () => {
  assert.deepStrictEqual(fair.computeOdds(equalTwoItems()), { a: 0.5, b: 0.5 });
  const odds = fair.computeOdds([
    { id: 'x', name: '', rarity: '', weight: 2, valueUsd: 1 },
    { id: 'y', name: '', rarity: '', weight: 5, valueUsd: 1 },
    { id: 'z', name: '', rarity: '', weight: 3, valueUsd: 1 },
  ]);
  assert.ok(Math.abs(odds.x - 0.2) < 1e-12);
  assert.ok(Math.abs(odds.y - 0.5) < 1e-12);
  assert.ok(Math.abs(odds.z - 0.3) < 1e-12);
  const sum = Object.values(odds).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-12);
});

test('resolveTicket 区间命中', () => {
  const table = { id: 't', version: 1, items: equalTwoItems(), createdAt: '2026-01-01T00:00:00.000Z', note: '' };
  assert.strictEqual(fair.resolveTicket(table, 1, fair.resolveItem), 'a');
  assert.strictEqual(fair.resolveTicket(table, 50000000, fair.resolveItem), 'a');
  assert.strictEqual(fair.resolveTicket(table, 50000001, fair.resolveItem), 'b');
  assert.strictEqual(fair.resolveTicket(table, 100000000, fair.resolveItem), 'b');
});

test('publishVersion 版本递增与只读历史', () => {
  const store = fair.createStore();
  const v1 = fair.publishVersion(store, 'box1', equalTwoItems(), 'init');
  assert.strictEqual(v1.version, 1);
  const v2items = equalTwoItems().map((i) => (i.id === 'a' ? { ...i, weight: 3 } : i));
  const v2 = fair.publishVersion(store, 'box1', v2items, 'boost a');
  assert.strictEqual(v2.version, 2);
  assert.strictEqual(store.get('box1', 1).items[0].weight, 1);
  assert.strictEqual(store.latest('box1').version, 2);
});

// ---- rtp.spec.ts ----
const EQUAL = [{ weight: 1, valueUsd: 10 }, { weight: 1, valueUsd: 20 }];
const THREE_ONE = [{ weight: 3, valueUsd: 10 }, { weight: 1, valueUsd: 20 }];

test('computeRtp 冻结向量', () => {
  assert.strictEqual(fair.computeRtp(EQUAL, 12), 1.25);
  assert.strictEqual(fair.computeRtp(THREE_ONE, 12), 1.0417);
});

test('computeRtp 输入校验', () => {
  assert.throws(() => fair.computeRtp(EQUAL, 0), /ERR_RTP_INPUT/);
  assert.throws(() => fair.computeRtp(EQUAL, -1), /ERR_RTP_INPUT/);
  assert.throws(() => fair.computeRtp([{ weight: 0, valueUsd: 10 }], 12), /ERR_RTP_INPUT/);
});

test('reelOffset 冻结向量', () => {
  assert.strictEqual(fair.reelOffset(7, 120, 20), -360);
  assert.strictEqual(fair.reelOffset(10, 120, 20), 0);
  assert.strictEqual(fair.reelOffset(0, 120, 20), -1200);
});

// ---- guarantee.spec.ts ----
test('guaranteeCredit 冻结向量', () => {
  assert.strictEqual(fair.guaranteeCredit(10, 5, 40), 10);
  assert.strictEqual(fair.guaranteeCredit(10, 5, 55), 0);
  assert.strictEqual(fair.guaranteeCredit(10, 5, 50), 0);
  assert.strictEqual(fair.guaranteeCredit(0, 5, 0), 0);
  assert.strictEqual(fair.guaranteeCredit(3, 3.33, 0), 9.99);
  assert.strictEqual(fair.guaranteedFloor(10, 5), 50);
  assert.strictEqual(fair.guaranteedFloor(0, 5), 0);
});

test('guaranteeCredit 负数输入', () => {
  assert.throws(() => fair.guaranteeCredit(-1, 5, 0), /ERR_GUARANTEE_INPUT/);
  assert.throws(() => fair.guaranteeCredit(1, -1, 0), /ERR_GUARANTEE_INPUT/);
});

// ---- verify.spec.ts ----
function equalTwoTable() {
  return { id: 'box1', version: 1, items: equalTwoItems(), createdAt: '2026-01-01T00:00:00.000Z', note: 'init' };
}

test('verifyEvidence 全链复算（digest 向量 + 命中 b）', () => {
  const r = fair.verifyEvidence({
    serverSeed: 'server-seed-alpha', clientSeed: 'client-seed-001', nonce: 1,
    commitHash: '09d012319a4c4398fdc06a09296a127064401abefd0084e37622e48e28678825',
    table: equalTwoTable(),
  });
  assert.strictEqual(r.inputOk, true);
  assert.strictEqual(r.commitMatch, true);
  assert.strictEqual(r.digest, 'da8a4173131f2e0517bd83fae513eaf5066074cdd8168ebafdbf76db7efccc93');
  assert.strictEqual(r.ticket, 52215558);
  assert.strictEqual(r.expectedItemId, 'b');
  assert.strictEqual(r.passed, true);
});

test('verifyEvidence commit 不匹配', () => {
  const r = fair.verifyEvidence({
    serverSeed: 'server-seed-alpha', clientSeed: 'client-seed-001', nonce: 1,
    commitHash: '0'.repeat(64), table: equalTwoTable(),
  });
  assert.strictEqual(r.commitMatch, false);
  assert.strictEqual(r.passed, false);
});

test('exportEvidenceBundle 可序列化含核心字段', () => {
  const bundle = JSON.parse(fair.exportEvidenceBundle({
    serverSeed: 'server-seed-alpha', clientSeed: 'client-seed-001', nonce: 1,
    commitHash: '09d012319a4c4398fdc06a09296a127064401abefd0084e37622e48e28678825',
    table: equalTwoTable(),
  }));
  assert.strictEqual(bundle.table.id, 'box1');
  assert.strictEqual(bundle.nonce, 1);
  assert.strictEqual(bundle.table.items.length, 2);
});

// ---- validateBoxEV（MX 适配，J04 新增）----
test('validateBoxEV：EV≥price 与 Σbps=10000', () => {
  const good = { price: 9900, items: [
    { odds_bps: 5000, value: 7000 }, { odds_bps: 4900, value: 12000 }, { odds_bps: 100, value: 60000 },
  ] };
  const r = fair.validateBoxEV(good);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.sumBps, 10000);

  const badSum = { price: 100, items: [{ odds_bps: 9999, value: 500 }] };
  assert.strictEqual(fair.validateBoxEV(badSum).ok, false);

  const lowEV = { price: 10000, items: [{ odds_bps: 10000, value: 5000 }] };
  const r2 = fair.validateBoxEV(lowEV);
  assert.strictEqual(r2.ok, false);
  assert.ok(r2.reasons[0].includes('ERR_EV_BELOW_PRICE'));

  assert.throws(() => fair.assertBoxValid(lowEV), /ERR_EV_BELOW_PRICE/);
});
