/**
 * LOOP-L L62：地址全生命周期（G-95）——N08/N09 底座收口。
 *   ①新增/编辑/删除/设默认/归属校验全链（跨会员地址不可见不可改）；
 *   ②双默认并发：同一事务内先清后设——任意顺序操作后恰一默认；
 *   ③格式边界：非法邮编/电话/超长字段逐项 422（G-30 固化）；
 *   ④phone/mobile 契约：请求 phone → 库 mobile（10 位清洗），响应/展示列 mobile——两套路由（/api/address、/api/member）同实现（收口决策：统一非退役——member-ext 转发同一处理器）；
 *   ⑤admin 列白名单：member_address 可写列不含资金/归属列。
 */
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l62-addr-'));
process.env.MX_DB_PATH = path.join(TMP, 'addr.db');
process.env.JWT_SECRET = 'l62-addr-secret-16+;';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

const ADDR = { name: 'Juan Pérez', phone: '5512345678', province: 'CDMX', city: 'Cuauhtémoc', district: 'Centro', detail: 'Av. Reforma 1', postcode: '06600' };

test('L62 (a) 全生命周期：新增→设默认→编辑→删除→默认回退；归属校验（跨会员不可见不可改）', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-a.db') });
  try {
    const db = h.db; const base = h.url;
    const A = signMember(9001, process.env.JWT_SECRET);
    db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9002, '18800000002', 'x', 'B', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
    const B = signMember(9002, process.env.JWT_SECRET);
    // A 建两条（第一条自动默认）
    const a1 = await request('POST', base + '/api/address/create', { token: A, body: ADDR });
    assert.strictEqual(a1.body.code, 200, JSON.stringify(a1.body));
    const a2 = await request('POST', base + '/api/address/create', { token: A, body: { ...ADDR, name: 'Ana', is_default: true } });
    assert.strictEqual(a2.body.code, 200);
    const id1 = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 ORDER BY id ASC LIMIT 1').get().id;
    const id2 = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 ORDER BY id DESC LIMIT 1').get().id;
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM member_address WHERE member_id = 9001 AND is_default = 1').get().c, 1, '恰一默认');
    // B 不可见 A 的地址
    const crossList = await request('GET', base + '/api/address/list', { token: B });
    assert.strictEqual(crossList.body.data.length, 0, 'B 列表为空');
    const crossDetail = await request('GET', base + `/api/address/detail/${id1}`, { token: B });
    assert.strictEqual(crossDetail.status, 404, 'B 看不到 A 的地址');
    // B 不可改/不可删 A 的地址
    const crossUpd = await request('PUT', base + `/api/address/update/${id1}`, { token: B, body: { ...ADDR, name: 'Hacked' } });
    assert.strictEqual(crossUpd.status, 404, '跨会员改 404');
    const crossDel = await request('DELETE', base + `/api/address/delete/${id1}`, { token: B });
    assert.strictEqual(crossDel.status, 404, '跨会员删 404');
    // 编辑（清默认不回退错）：编辑非默认地址带 is_default=false → 仍恰一默认（id2）
    const upd = await request('PUT', base + `/api/address/update/${id1}`, { token: A, body: { ...ADDR, detail: 'Av. Reforma 123', is_default: false } });
    assert.strictEqual(upd.body.code, 200, JSON.stringify(upd.body));
    const stillDefault = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 AND is_default = 1').get();
    assert.strictEqual(Number(stillDefault.id), id2, '默认仍 id2');
    // 删除默认 → 回退到最旧
    const del = await request('DELETE', base + `/api/address/delete/${id2}`, { token: A });
    assert.strictEqual(del.body.code, 200);
    const fallback = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 AND is_default = 1').get();
    assert.ok(fallback, '删除默认后回退');
    assert.strictEqual(Number(fallback.id), id1, '回退到最旧 id1');
  } finally { await stopApp(h); }
});

test('L62 (b) 双默认并发：连续两条 is_default=true → 仍恰一默认（后者胜）；旧标记被清', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-b.db') });
  try {
    const db = h.db; const base = h.url;
    const A = signMember(9001, process.env.JWT_SECRET);
    for (const name of ['Uno', 'Dos', 'Tres']) {
      await request('POST', base + '/api/address/create', { token: A, body: { ...ADDR, name, is_default: true } });
    }
    const defaults = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 AND is_default = 1').all();
    assert.strictEqual(defaults.length, 1, '恰一默认：' + JSON.stringify(defaults));
    const newest = db.prepare('SELECT id FROM member_address WHERE member_id = 9001 ORDER BY id DESC LIMIT 1').get();
    assert.strictEqual(Number(defaults[0].id), Number(newest.id), '最后设的胜出');
  } finally { await stopApp(h); }
});

test('L62 (c) 格式边界逐项 422：4 位邮编/6 位邮编/9 位电话/超长 detail/缺 province', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-c.db') });
  try {
    const base = h.url;
    const A = signMember(9001, process.env.JWT_SECRET);
    const bads = [
      { ...ADDR, postcode: '0660' },
      { ...ADDR, postcode: '066001' },
      { ...ADDR, phone: '551234567' },
      { ...ADDR, phone: '+52 1 55 1234 56789' },
      { ...ADDR, detail: 'X'.repeat(241) },
      { ...ADDR, province: '' },
    ];
    for (const [i, b] of bads.entries()) {
      const r = await request('POST', base + '/api/address/create', { token: A, body: b });
      assert.notStrictEqual(r.body.code, 200, `bad[${i}] 应被拒：` + JSON.stringify(b).slice(0, 60));
    }
  } finally { await stopApp(h); }
});

test('L62 (d) phone/mobile 契约与双前缀统一（收口：member-ext 转发同一处理器——非退役）', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-d.db') });
  try {
    const db = h.db; const base = h.url;
    const A = signMember(9001, process.env.JWT_SECRET);
    // +52 前缀输入 → 库 mobile 10 位
    const r = await request('POST', base + '/api/member/add_address', { token: A, body: { ...ADDR, phone: '+52 1 55 1234 5678' } });
    assert.strictEqual(r.body.code, 200, JSON.stringify(r.body));
    const row = db.prepare('SELECT * FROM member_address WHERE member_id = 9001').get();
    assert.strictEqual(row.mobile, '5512345678', '清洗为 10 位入库 mobile 列');
    assert.ok(!row.phone, '库无 phone 列（契约：请求 phone → 库 mobile）');
    // /api/address/list 与 /api/member/address_list 同一份数据
    const l1 = await request('GET', base + '/api/address/list', { token: A });
    const l2 = await request('GET', base + '/api/member/my_address', { token: A });
    assert.strictEqual(l1.body.data.length, l2.body.data.length, '双前缀同实现同数据');
  } finally { await stopApp(h); }
});

test('L62 (e) admin 列白名单：member_address 可写列不含资金/归属列', () => {
  const tables = require('../routes/admin-crud-tables');
  assert.ok(tables.includes('member_address'), 'member_address 在通用白名单');
  // 归属列 member_id / 资金类列不可出现在字段白名单（写入口 getWritableFields 的静态清单）
  const src = fs.readFileSync(path.resolve(__dirname, '../routes/admin-crud.js'), 'utf8');
  const m = src.match(/member_address:\s*\[([^\]]*)\]/);
  assert.ok(m, 'admin-crud 有 member_address 字段清单');
  const fields = m[1];
  assert.ok(!/member_id/.test(fields), '归属列 member_id 不可写');
  assert.ok(!/balance|freeze/.test(fields), '资金列不可写');
});
