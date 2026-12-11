/**
 * 奖品在售批量查询（上线前性能优化）：GET /api/goods/on_sale?ids=
 * 商店橱窗此前对每个奖品各发一次 /goods/boxes/:id（500 个奖品 = 500 次请求）；本接口一次给出结果。
 * 契约：口径必须与 GET /api/goods/boxes/:id 完全一致——同样的在售槽位判定、同样不按奖品状态过滤、奖品必须存在。
 * 用真实挂载支架（schema.sql + 迁移后的夹具库）在随机端口起应用；全程只读。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startApp, stopApp, request } = require('./helpers/retired-routes');

const DB_PATH = path.join(os.tmpdir(), `api-goods-on-sale-${process.pid}.db`);
// 临时应用的签名密钥：每次随机生成，文件里不写任何可用的口令
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(24).toString('hex');

const COUNT_SQL = ['SELECT COUNT(*) AS c FROM goods', 'SELECT COUNT(*) AS c FROM blind_box', 'SELECT COUNT(*) AS c FROM blind_box_goods'];
const ON_SALE = [101, 102, 108];
let handle = null;
const slot = (boxId, goodsId, status = 1) => ({ box_id: boxId, goods_name: `Premio ${goodsId}`, rate: 10, status, mx_meta: JSON.stringify({ goods_id: goodsId, odds_bps: 1000, value_cents: 100000 }) });
const ask = async (arr) => (await request('GET', handle.url + '/api/goods/on_sale?ids=' + arr.join(','))).body;

test('支架：起应用并造夹具（口径对照用）', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  const db = handle.db;
  // 101 在售（盒 8001）；102 在售（两个盒）；103 槽位停用；104 盒子停用；105 盒子 id < 8001；106 不在任何槽位；
  // 107 所在槽位 mx_meta 损坏；108 奖品已下架但在在售槽位里（/boxes/:id 不按奖品状态过滤）；
  // 110 所在槽位 mx_meta 为空；109 槽位可解析但 goods 表里没有这个奖品
  for (const id of [101, 102, 103, 104, 105, 106, 107, 110]) db.prepare('INSERT INTO goods (id, name, price, stock, status) VALUES (?, ?, 100, 1, 1)').run(id, 'Premio ' + id);
  db.prepare("INSERT INTO goods (id, name, price, stock, status) VALUES (108, 'Premio desactivado', 100, 1, 0)").run();
  const box = db.prepare('INSERT INTO blind_box (id, name, price, status) VALUES (?, ?, 299, ?)');
  for (const [id, status] of [[8001, 1], [8002, 1], [8003, 0], [7001, 1]]) box.run(id, 'Caja ' + id, status);
  const ins = db.prepare('INSERT INTO blind_box_goods (box_id, goods_name, rate, status, mx_meta) VALUES (@box_id, @goods_name, @rate, @status, @mx_meta)');
  for (const s of [
    slot(8001, 101), slot(8001, 102), slot(8002, 102), slot(8002, 103, 0), slot(8003, 104),
    slot(7001, 105), slot(8002, 108), slot(8002, 109), { ...slot(8002, 107), mx_meta: '{bad json' }, { ...slot(8001, 110), mx_meta: null },
  ]) ins.run(s);
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('① 口径一致：批量结果 = 逐个 /goods/boxes/:id 返回 200 的奖品集合', async () => {
  const all = [110, 101, 102, 103, 104, 105, 106, 107, 108, 109, 999];
  const body = await ask(all);
  assert.strictEqual(body.code, 200, JSON.stringify(body));
  const expected = [];
  const seen = {};
  for (const id of all) {
    const r = await request('GET', handle.url + '/api/goods/boxes/' + id);
    seen[id] = r.body && r.body.code;
    if (r.body && r.body.code === 200) expected.push(id);
  }
  assert.deepStrictEqual(expected, ON_SALE, '夹具自检：逐个反查应恰有这三个在售，实际 ' + JSON.stringify(seen));
  assert.deepStrictEqual(body.data.on_sale, expected, '批量结果必须与逐个反查一致');
});

test('② 响应形态：data.on_sale 是升序数字数组；重复、乱序输入不影响结果；无在售时为空数组', async () => {
  const a = await ask([108, 101, 101, 102]);
  assert.deepStrictEqual(a.data, { on_sale: ON_SALE });
  for (const id of a.data.on_sale) assert.strictEqual(typeof id, 'number');
  assert.deepStrictEqual((await ask([106, 107, 110, 999])).data, { on_sale: [] });
});

test('③ 参数校验：缺失 / 为空 / 非数字 / 重复参数 / 超过 500 个 → 400', async () => {
  for (const q of ['', 'ids=', 'ids=%20', 'ids=abc', 'ids=1,,2', 'ids=1,-2', 'ids=1.5', 'ids=1;2', 'ids=1&ids=2']) {
    const r = await request('GET', handle.url + '/api/goods/on_sale' + (q ? '?' + q : ''));
    assert.strictEqual(r.body.code, 400, `${q || '(无参数)'} 应 400，实际 ${JSON.stringify(r.body).slice(0, 90)}`);
  }
  assert.strictEqual((await ask(Array.from({ length: 501 }, (_, i) => i + 1))).code, 400, '501 个 id 应 400');
});

test('④ 上限：恰好 500 个 id 可以一次查完', async () => {
  const body = await ask(Array.from({ length: 500 }, (_, i) => i + 1));
  assert.strictEqual(body.code, 200);
  assert.deepStrictEqual(body.data.on_sale, ON_SALE);
});

test('⑤ 只读：查询前后相关表的行数不变', async () => {
  const db = handle.db;
  const snap = () => COUNT_SQL.map((sql) => db.prepare(sql).get().c).join(',');
  const before = snap();
  await ask([101, 102, 103]);
  assert.strictEqual(snap(), before);
});

test('⑥ 语句复用后既有接口结果不变：/goods/list 翻页与重复、/goods/detail/:id、/goods/categories', async () => {
  const idsOf = (r) => r.body.data.list.map((g) => g.id).join(',');
  const l1 = await request('GET', handle.url + '/api/goods/list?limit=3&page=1');
  const l2 = await request('GET', handle.url + '/api/goods/list?limit=3&page=2');
  const l3 = await request('GET', handle.url + '/api/goods/list?limit=3&page=1');
  assert.strictEqual(idsOf(l1), idsOf(l3), '同参数两次结果应一致');
  assert.notStrictEqual(idsOf(l1), idsOf(l2), '翻页后应是不同的行');
  assert.strictEqual((await request('GET', handle.url + '/api/goods/list?limit=3&page=1&category_id=0')).body.code, 200);
  assert.strictEqual((await request('GET', handle.url + '/api/goods/detail/101')).body.data.id, 101);
  assert.strictEqual((await request('GET', handle.url + '/api/goods/detail/108')).body.code, 404, '下架奖品的详情仍应是 404');
  assert.strictEqual((await request('GET', handle.url + '/api/goods/categories')).body.code, 200);
});

test('清理：停掉临时应用并删除夹具库', async () => {
  await stopApp(handle);
  handle = null;
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(DB_PATH + suffix); } catch { /* 本就不存在 */ } }
});
