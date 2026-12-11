/**
 * 后台通用列表的筛选（上线前评估：搜索此前是精确相等，输入关键字查不到任何行）：
 *   ——文本列按「包含」匹配；% 与 _ 按字面处理；非文本列仍精确相等；原有按精确值查询的用法不受影响。
 * 用真实挂载支架起应用（helpers/retired-routes：index.js 的挂载还原 + schema.sql 与迁移后的夹具库）。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

const DB_PATH = path.join(os.tmpdir(), `api-admin-crud-search-${process.pid}.db`);
// 临时应用的签名密钥：每次随机生成，文件里不写任何可用的口令
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(24).toString('hex');
const SECRET = process.env.JWT_SECRET;

let handle = null;
let token = '';
const list = async (query) => (await request('GET', handle.url + '/admin/currency/list?' + query, { token })).body;
// 夹具行统一用 Z 前缀，迁移自带的国家 / 币种数据不参与断言
const mine = (r) => r.data.map((x) => x.code).filter((c) => c.startsWith('Z')).sort();

test('支架：起应用并造夹具', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  token = signAdmin(1, SECRET);
  handle.db.prepare("INSERT INTO currency (code, name, status) VALUES ('ZMXN', 'Peso zmx', 1), ('ZUSD', 'Dolar zusd', 1), ('ZEUR', 'Euro zur', 0), ('ZA%B', 'Literal z', 1)").run();
});

test('文本列按包含匹配：片段命中，且不区分大小写', async () => {
  assert.deepStrictEqual(mine(await list('code=zus')), ['ZUSD']);
  assert.deepStrictEqual(mine(await list('name=PESO ZMX')), ['ZMXN']);
  assert.deepStrictEqual(mine(await list('code=eur')), ['ZEUR']);
  assert.deepStrictEqual(mine(await list('code=zxy')), []);
});

test('% 与 _ 按字面处理，不当通配符', async () => {
  // 不转义时 % 会匹配全部行
  assert.deepStrictEqual(mine(await list('code=' + encodeURIComponent('%'))), ['ZA%B']);
  assert.deepStrictEqual(mine(await list('code=' + encodeURIComponent('_'))), []);
});

test('非文本列仍精确相等；多个条件取交集', async () => {
  assert.deepStrictEqual(mine(await list('status=1')), ['ZA%B', 'ZMXN', 'ZUSD']);
  assert.deepStrictEqual(mine(await list('status=0')), ['ZEUR']);
  assert.deepStrictEqual(mine(await list('status=0&code=z')), ['ZEUR']);
  assert.deepStrictEqual(mine(await list('status=7')), []);
});

test('原有按精确值查询的用法不受影响', async () => {
  assert.deepStrictEqual(mine(await list('code=ZMXN')), ['ZMXN']);
  assert.deepStrictEqual(mine(await list('name=' + encodeURIComponent('Dolar zusd'))), ['ZUSD']);
});

test('收尾：关闭临时应用', async () => {
  await stopApp(handle);
});
