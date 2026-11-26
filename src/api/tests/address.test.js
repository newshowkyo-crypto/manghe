// LOOP-K N08/N09 专项行为测试：地址后端收敛（G-31 双前缀同实现）、七项校验（G-30）、默认地址（G-32）
// ——真实调用 routes/address.js 的处理器（经 member-ext 转发与 /api/address 两个前缀）
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n08-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'address-fix-test-secret-16+;';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N08/N09-fix 地址：/api/address 与 /api/member 两前缀同实现；七项校验；默认唯一与自动回退；移动清洗', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const token = signMember(9001, process.env.JWT_SECRET);
    // 非法：邮编 4 位（合法长度检查的反向锚点）与缺 postcode
    const bad = await request('POST', base + '/api/address/create', { token, body: { name: 'Juan', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1' } });
    assert.notStrictEqual(bad.body.code, 200, '缺邮编被拒');
    const badPc = await request('POST', base + '/api/address/create', { token, body: { name: 'Juan', phone: '5512345678', province: 'CDMX', city: 'CDMX', district: 'C', detail: 'X 1', postcode: '0660' } });
    assert.notStrictEqual(badPc.body.code, 200, '4 位邮编被拒（G-30：恰 5 位）');
    // 合法（+52 带前缀输入，入库前清洗成 10 位）
    const ok1 = await request('POST', base + '/api/address/create', { token, body: { name: 'Juan Pérez', phone: '+52 55 1234 5678', province: 'CDMX', city: 'Cuauhtémoc', district: 'Centro', detail: 'Av. Reforma 1', postcode: '06600' } });
    assert.strictEqual(ok1.body.code, 200, '合法建址 200：' + JSON.stringify(ok1.body).slice(0, 120));
    const row1 = db.prepare("SELECT * FROM member_address WHERE member_id = 9001 ORDER BY id DESC LIMIT 1").get();
    assert.strictEqual(row1.mobile, '5512345678', '手机入库清洗为 10 位');
    assert.strictEqual(row1.is_default, 1, '第一条地址自动默认');
    // 双前缀同实现：/api/member/add_address 与 /api/address/create 落同一函数（列出一致）
    const ok2 = await request('POST', base + '/api/member/add_address', { token, body: { name: 'Ana López', phone: '55 8765 4321', province: 'JAL', city: 'Guadalajara', district: 'Americana', detail: 'Calle 2', postcode: '44160' } });
    assert.strictEqual(ok2.body.code, 200, 'member 前缀建址 200');
    const both = db.prepare('SELECT count(*) c FROM member_address WHERE member_id = 9001').get().c;
    assert.strictEqual(both, 2, '两前缀共用一份实现（同表可见）');
    // 默认唯一
    const defaults = db.prepare('SELECT count(*) c FROM member_address WHERE member_id = 9001 AND is_default = 1').get().c;
    assert.strictEqual(defaults, 1, '同一时间只有一条默认');
    // 删除默认 → 最早创建的自动回退
    const del = await request('DELETE', base + `/api/address/delete/${row1.id}`, { token });
    assert.strictEqual(del.body.code, 200, '删除默认地址 200');
    const fallback = db.prepare('SELECT id, is_default FROM member_address WHERE member_id = 9001 AND is_default = 1').get();
    assert.ok(fallback, '删除后仍有默认');
    // 列表读取（my_address 转发同实现）
    const list = await request('GET', base + '/api/member/my_address', { token });
    assert.strictEqual(list.body.code, 200, 'my_address 200');
    assert.ok((list.body.data || []).length >= 1, '列表非空');
    t.diagnostic('地址双前缀/校验/默认回退 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});
