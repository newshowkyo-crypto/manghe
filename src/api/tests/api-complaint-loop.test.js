/**
 * 意见反馈闭环（前台提交 → 后台处理 → 前台看到回复），上线前评估实测发现的断点：
 *   ——前台表单不带订单号，而 /api/complaint_api/submit 强制要求订单号：顾客永远提交不了（必 400）；
 *   ——complaint_message 表从未被建过：后台带回复处理时 INSERT 报「no such table」→ 500（回复其实已落库）；
 *   ——图片字段原样入库，前台传的是对象数组。
 * 用真实挂载支架（helpers/retired-routes：index.js 的挂载还原 + schema.sql 与迁移后的夹具库）起应用。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { startApp, stopApp, signAdmin, signMember, request } = require('./helpers/retired-routes');

const DB_PATH = path.join(os.tmpdir(), `api-complaint-loop-${process.pid}.db`);
// 临时应用的签名密钥：每次随机生成，文件里不写任何可用的口令
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(24).toString('hex');
const SECRET = process.env.JWT_SECRET;
const MEMBER_ID = 9001;

let handle = null;
let adminToken = '';
let memberToken = '';
let otherToken = '';
const call = (method, p, body, token) => request(method, handle.url + p, { token, body });
const admin = (method, p, body) => call(method, p, body, adminToken);
const member = (method, p, body) => call(method, p, body, memberToken);
const scalar = (sql) => handle.db.prepare(sql).get().c;
const rowsOf = (memberId) => handle.db.prepare('SELECT * FROM complaint WHERE member_id = ? ORDER BY id').all(memberId);

test('支架：起应用并造夹具', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  handle.db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (?, '55000000002', 'x', 1)").run(MEMBER_ID + 1);
  handle.db.prepare("INSERT INTO blind_box (id, name, price, status) VALUES (9301, 'Caja de prueba', 100, 1)").run();
  handle.db.prepare("INSERT INTO blind_box_order (order_no, member_id, box_id, unit_price, total_price) VALUES ('FB-OWN-1', ?, 9301, 100, 100)").run(MEMBER_ID);
  adminToken = signAdmin(1, SECRET);
  memberToken = signMember(MEMBER_ID, SECRET);
  otherToken = signMember(MEMBER_ID + 1, SECRET);
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('迁移 045：complaint_message 表存在（此前全仓库没有建表语句）', () => {
  const n = scalar("SELECT COUNT(*) c FROM sqlite_master WHERE type = 'table' AND name = 'complaint_message'");
  assert.strictEqual(n, 1, 'complaint_message 应已建表');
});

test('不带订单号也能提交；图片只收本站上传地址、最多 3 张', async () => {
  const r = await member('POST', '/api/complaint_api/submit', {
    type: 'bug',
    content: 'La app se cierra al abrir la caja',
    images: ['/uploads/a.png', 'https://otro-lado.example/x.png', { url: '/uploads/b.png' }, '/uploads/c.png', '/uploads/d.png'],
  });
  assert.strictEqual(r.body && r.body.code, 200, '应 200，实际 ' + JSON.stringify(r.body));
  const row = handle.db.prepare('SELECT * FROM complaint WHERE id = ?').get(r.body.data.id);
  assert.strictEqual(row.member_id, MEMBER_ID);
  assert.strictEqual(row.order_no, null, '订单号为空');
  assert.strictEqual(row.status, 0);
  assert.deepStrictEqual(JSON.parse(row.images), ['/uploads/a.png', '/uploads/c.png', '/uploads/d.png'], '外站地址与对象被丢弃，超过 3 张被截断');
});

test('带自己的订单号可以提交；带别人的订单号 404 且不落库', async () => {
  const r1 = await member('POST', '/api/complaint_api/submit', { order_no: 'FB-OWN-1', type: 'other', content: 'Consulta sobre mi pedido' });
  assert.strictEqual(r1.body && r1.body.code, 200, JSON.stringify(r1.body));
  const r2 = await member('POST', '/api/complaint_api/submit', { order_no: 'NO-EXISTE', type: 'other', content: 'No deberia entrar' });
  assert.strictEqual(r2.body && r2.body.code, 404, '不属于自己的订单号应 404');
  assert.strictEqual(scalar("SELECT COUNT(*) c FROM complaint WHERE order_no = 'NO-EXISTE'"), 0, '不得落库');
});

test('缺类型或内容：400，不落库', async () => {
  const before = rowsOf(MEMBER_ID).length;
  for (const body of [{ content: 'sin tipo' }, { type: 'bug' }]) {
    const r = await member('POST', '/api/complaint_api/submit', body);
    assert.strictEqual(r.body && r.body.code, 400, JSON.stringify(body));
  }
  assert.strictEqual(rowsOf(MEMBER_ID).length, before);
});

test('后台带回复处理：200（此前 500），回复落库并记一条消息；顾客在反馈记录里看得到', async () => {
  const list = await admin('GET', '/admin/complaint/list?page=1&limit=20');
  assert.strictEqual(list.body && list.body.code, 0, JSON.stringify(list.body));
  assert.strictEqual(list.body.count, 2, '两条反馈');
  const first = list.body.data.find((c) => c.order_no === null);
  assert.strictEqual(first.member_id, MEMBER_ID, '后台列表带会员编号');

  const r = await admin('POST', '/admin/complaint/process', { id: first.id, status: 2, reply: 'Ya lo corregimos, gracias' });
  assert.strictEqual(r.body && r.body.code, 200, '带回复处理应 200（此前是 500）：' + JSON.stringify(r.body));
  assert.strictEqual(handle.db.prepare('SELECT status, reply FROM complaint WHERE id = ?').get(first.id).status, 2);
  const msg = handle.db.prepare('SELECT complaint_id, member_id, content FROM complaint_message').all();
  assert.strictEqual(msg.length, 1, 'complaint_message 记一条');
  assert.ok(msg[0].content.endsWith('Ya lo corregimos, gracias'), '消息内容带回复原文');

  const mine = await member('GET', '/api/complaint_api/my_list');
  const seen = (mine.body.data || []).find((c) => c.id === first.id);
  assert.strictEqual(seen.status, 2, '顾客看到状态已解决');
  assert.strictEqual(seen.reply, 'Ya lo corregimos, gracias', '顾客看得到回复');

  const others = await call('GET', '/api/complaint_api/my_list', undefined, otherToken);
  assert.deepStrictEqual(others.body.data, [], '别人看不到');
});

test('收尾：停应用', async () => {
  await stopApp(handle);
});
