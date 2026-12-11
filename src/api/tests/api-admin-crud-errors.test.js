/**
 * 后台通用增删改的错误出口与能力集（上线前评估实测发现的缺口）：
 *   ——写入撞上数据库约束时返回 400 + ERR_ 业务码（能点名时点名出错列），不再是未捕获的 500；
 *   ——advert 的名称可写、position 必填；admin / auth_group 的能力集不再宣告被 escalationGuard 拒绝的批量与导入。
 * 用真实挂载支架（helpers/retired-routes：index.js 的挂载还原 + schema.sql 与迁移后的夹具库）起应用。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

const DB_PATH = path.join(os.tmpdir(), `api-admin-crud-errors-${process.pid}.db`);
// 临时应用的签名密钥：每次随机生成，文件里不写任何可用的口令
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(24).toString('hex');
const SECRET = process.env.JWT_SECRET;

let handle = null;
let token = '';
const call = (method, p, body) => request(method, handle.url + p, { token, body });
const scalar = (sql) => handle.db.prepare(sql).get().c;

test('支架：起应用并造夹具', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  // 生产在库已初始化的进程里是开着外键跑的（lib/db.getDB）；夹具库是本次新建的，init() 执行 schema.sql
  // 后连接上的外键开关是关的，这里显式打开，按生产状态验证约束
  handle.db.pragma('foreign_keys = ON');
  token = signAdmin(1, SECRET);
  handle.db.prepare("INSERT INTO currency (code, name) VALUES ('TST', 'Peso de prueba'), ('TST2', 'Segundo peso')").run();
  handle.db.prepare("INSERT INTO welfare_room (id, name) VALUES (77, 'Sala de prueba')").run();
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('create 缺必填列：400 + ERR_REQUIRED_FIELD 点名列，行数不变（此前是 500）', async () => {
  const before = scalar('SELECT COUNT(*) c FROM advert');
  const r = await call('POST', '/admin/advert/create', { name: 'Sin posicion', image: '/x.png', link: '/x', status: 1, sort: 1 });
  assert.strictEqual(r.body && r.body.code, 400, '应 400，实际 ' + JSON.stringify(r.body));
  assert.ok(/^ERR_REQUIRED_FIELD: (?:advert\.)?position$/.test(r.body.msg), '点名缺的列，实际 ' + r.body.msg);
  assert.strictEqual(scalar('SELECT COUNT(*) c FROM advert'), before, '不得落库');
});

test('create 的名称可写：advert 带上 position 新增成功，名称落库', async () => {
  const r = await call('POST', '/admin/advert/create', { position: 'home', name: 'Promo de prueba', image: '/x.png', link: '/x', status: 1, sort: 1 });
  assert.strictEqual(r.body && r.body.code, 200, JSON.stringify(r.body));
  const row = handle.db.prepare('SELECT name, position FROM advert WHERE id = ?').all(r.body.data.id)[0];
  assert.deepStrictEqual(row, { name: 'Promo de prueba', position: 'home' });
});

test('外键引用不存在的行：400 + ERR_INVALID_REFERENCE（此前是 500）', async () => {
  const before = scalar('SELECT COUNT(*) c FROM country_currency');
  const r = await call('POST', '/admin/country_currency/create', { country_code: 'XX', country_name: 'Ninguno', currency_id: 999999 });
  assert.strictEqual(r.body && r.body.code, 400, JSON.stringify(r.body));
  assert.strictEqual(r.body.msg, 'ERR_INVALID_REFERENCE');
  assert.strictEqual(scalar('SELECT COUNT(*) c FROM country_currency'), before);
});

test('唯一值重复：create 与 update 都是 400 + ERR_DUPLICATE_VALUE 点名列', async () => {
  const dup = await call('POST', '/admin/currency/create', { code: 'TST', name: 'Repetido' });
  assert.strictEqual(dup.body.code, 400, JSON.stringify(dup.body));
  assert.strictEqual(dup.body.msg, 'ERR_DUPLICATE_VALUE: code');

  const second = handle.db.prepare("SELECT id FROM currency WHERE code = 'TST2'").get().id;
  const upd = await call('POST', '/admin/currency/update', { id: second, code: 'TST', name: 'Segundo peso' });
  assert.strictEqual(upd.body.code, 400, JSON.stringify(upd.body));
  assert.strictEqual(upd.body.msg, 'ERR_DUPLICATE_VALUE: code');
  assert.strictEqual(scalar("SELECT COUNT(*) c FROM currency WHERE code = 'TST2'"), 1, '原值不得被改');
});

test('删除被其它表引用的行：400 + ERR_IN_USE，行还在（此前是 500）', async () => {
  const link = await call('POST', '/admin/welfare_room_goods/create', { room_id: 77, goods_id: 1, qty: 1 });
  assert.strictEqual(link.body.code, 200, JSON.stringify(link.body));
  const r = await call('POST', '/admin/welfare_room/delete', { id: 77 });
  assert.strictEqual(r.body && r.body.code, 400, JSON.stringify(r.body));
  assert.strictEqual(r.body.msg, 'ERR_IN_USE');
  assert.strictEqual(scalar('SELECT COUNT(*) c FROM welfare_room WHERE id = 77'), 1, '被引用的行不得删除');
});

test('能力集：auth_group 不宣告批量与导入；advert 含 create', async () => {
  const g = await call('GET', '/admin/auth_group/capabilities');
  assert.strictEqual(g.body.code, 200);
  const ops = g.body.data.operations;
  for (const op of ['batchDelete', 'batchUpdate', 'batchStatus', 'import']) assert.ok(!ops.includes(op), 'auth_group 不应宣告 ' + op);
  for (const op of ['list', 'create', 'update', 'delete']) assert.ok(ops.includes(op), 'auth_group 应保留 ' + op);

  const a = await call('GET', '/admin/advert/capabilities');
  assert.ok(a.body.data.operations.includes('create'));
});

test('收尾：关闭临时应用', async () => {
  await stopApp(handle);
});
