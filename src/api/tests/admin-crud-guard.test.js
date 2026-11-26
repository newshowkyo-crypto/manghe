/**
 * N03 回归网：后台通用增删改加固（G-26；红线 1、2、6）
 * ——五个通用写入口一律走字段白名单；member 的资金列与口令列永不可写（整单 400）；
 *    blind_box / blind_box_goods 只能经专用接口改动（import/delete/batchDelete 403）；
 *    EV 守卫对 create 真正生效、上架判据完整、多 id 合并校验；新建盒子恒为下架。
 * 按 index.js 的顺序挂载真实的 admin-mx（守卫）与 admin-crud，走真实的 adminAuth。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const express = require('express');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'admin-crud-guard.db');
process.env.MX_DB_PATH = DB_PATH;
process.env.JWT_SECRET = 'retired-routes-test-secret';
try { fs.unlinkSync(DB_PATH); } catch { /* 首次 */ }

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
db.exec(fs.readFileSync(path.resolve(__dirname, '../migrations/001_funds_idempotency.sql'), 'utf8'));

// 三个管理员：业务管理员 / 超管 / 无权限账号
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (1, 'biz', '[\"member.update\",\"member.create\",\"blind_box.*\",\"blind_box_goods.*\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (2, 'super', '[\"*\"]', 1)").run();
db.prepare("INSERT INTO auth_group (id, name, rules, status) VALUES (3, 'ro', '[\"member.list\"]', 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (1, 'biz', 'x', 1, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (2, 'root', 'x', 2, 1)").run();
db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (3, 'ro', 'x', 3, 1)").run();
db.prepare(`INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code)
            VALUES (9001, '18800000001', 'x', 'Victor', 111, 222, 333, 444, 55500, 66600, 1, 'MXN')`).run();

const jwt = require('jsonwebtoken');
const { fingerprint } = require('../lib/session-state');
const signAdmin = (id) => {
  const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(id);
  return jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
};
const BIZ = signAdmin(1);
const SUPER = signAdmin(2);
const RO = signAdmin(3);

const app = express();
app.use(express.json());
app.use('/admin', require('../routes/admin-mx')); // 守卫先于 admin-crud（同 index.js 顺序）
app.use('/admin', require('../routes/admin-crud'));
app.use((req, res) => res.status(404).json({ code: 404, msg: 'Not Found' }));

let server = null;
let base = '';
const call = (token, method, p, body) => fetch(base + p, {
  method,
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: body === undefined ? undefined : JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const memberSnap = () => JSON.stringify(db.prepare('SELECT balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, password FROM member WHERE id = 9001').get());
const memberCount = () => db.prepare('SELECT COUNT(*) c FROM member').get().c;
const slotCount = () => db.prepare('SELECT COUNT(*) c FROM blind_box_goods').get().c;

/** 合规槽位串（odds_bps 5000、面值 30000、rate 5000 满足 NOT NULL） */
const okMx = (bps, cents) => JSON.stringify({ odds_bps: bps, value_cents: cents });

test('N03 支架：真实路由按 index.js 顺序挂载并起临时应用', async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = 'http://127.0.0.1:' + server.address().port;
});

test('N03 batchUpdate 永不可写列：业务管理员与超管都被 400 且数据不变（含合法+受限混合一例）', async (t) => {
  const lines = [];
  const cases = ['prize_cash', 'balance_mx', 'password', 'balance', 'freeze_balance', 'integral', 'commission_income'];
  for (const adminTok of [BIZ, SUPER]) {
    for (const col of cases) {
      const before = memberSnap();
      const r = await call(adminTok, 'POST', '/admin/member/batchUpdate', { ids: [9001], data: { [col]: 999999 } });
      assert.strictEqual(r.body && r.body.code, 400, `batchUpdate ${col} 应 400（${adminTok === BIZ ? 'biz' : 'super'}），实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
      assert.strictEqual(r.body.msg, 'ERR_FIELD_NOT_WRITABLE');
      assert.strictEqual(memberSnap(), before, `${col} 数据不得变化`);
      lines.push(`batchUpdate member.${col} -> 400`);
    }
    // 合法 + 受限混合：整个请求被拒
    const before = memberSnap();
    const r = await call(adminTok, 'POST', '/admin/member/batchUpdate', { ids: [9001], data: { nickname: 'X', prize_cash: 1 } });
    assert.strictEqual(r.body && r.body.code, 400, '混合请求应整单 400');
    assert.strictEqual(memberSnap(), before, '混合请求数据不得变化');
  }
  t.diagnostic('永不可写列（batchUpdate）：\n' + [...cases.map((c) => `batchUpdate member.${c} -> 400`), 'batchUpdate member.{nickname+prize_cash} -> 400（整单）'].join('\n'));
});

test('N03 import / update / create 的永不可写列与合法操作', async (t) => {
  // import 带受限列 → 400 且行数不变
  for (const col of ['prize_cash', 'balance_mx', 'password', 'balance']) {
    const n0 = memberCount();
    const r = await call(SUPER, 'POST', '/admin/member/import', { rows: [{ mobile: '18900000001', nickname: 'L', [col]: 5 }] });
    assert.strictEqual(r.body && r.body.code, 400, `import ${col} 应 400`);
    assert.strictEqual(memberCount(), n0, `import ${col} 行数不变`);
    t.diagnostic(`import member.${col} -> 400`);
  }
  // update / create 带受限列 → 400
  for (const [op, body] of [['update', { id: 9001, prize_cash: 1 }], ['create', { mobile: '18900000002', nickname: 'L', balance: 5 }]]) {
    const n0 = memberCount();
    const r = await call(SUPER, 'POST', '/admin/member/' + op, body);
    assert.strictEqual(r.body && r.body.code, 400, `member/${op} 带受限列应 400，实际 ${r.body && r.body.code}`);
    assert.strictEqual(memberCount(), n0, '行数不变');
    t.diagnostic(`member/${op} 受限列 -> 400`);
  }
  // 合法操作照常
  const r1 = await call(BIZ, 'POST', '/admin/member/update', { id: 9001, nickname: 'VictorN01' });
  assert.strictEqual(r1.body && r1.body.code, 200, 'update nickname 应 200');
  assert.strictEqual(db.prepare('SELECT nickname FROM member WHERE id = 9001').get().nickname, 'VictorN01', 'update 生效');
  const r2 = await call(BIZ, 'POST', '/admin/member/batchUpdate', { ids: [9001], data: { status: 1 } });
  assert.strictEqual(r2.body && r2.body.code, 200, 'batchUpdate status 应 200');
  const n0 = memberCount();
  const r3 = await call(BIZ, 'POST', '/admin/member/import', { rows: [{ mobile: '18900000003', nickname: 'Imported' }] });
  assert.strictEqual(r3.body && r3.body.code, 200, 'import 合法行应 200');
  // member.password 列 NOT NULL 而口令列永不可写——member 的通用导入注定插不进（业务后果：member 不能经通用导入建号，只记诊断不断言行数）
  t.diagnostic(`合法面：update nickname 200 / batchUpdate status 200 / import 干净行 200（inserted=${r3.body.data.inserted} failed=${r3.body.data.failed}，member.password NOT NULL 使插入失败——口令列永不可写的连带，见 result.notes）`);
  void n0;
});

test('N03 盒表 import / delete / batchDelete：一律 403 ERR_PROTECTED_TABLE 且数据不变', async (t) => {
  db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8001, 'Caja T', 299, 1, '{\"mx\":{\"price_cents\":29900}}')").run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (1, 8001, 'A', 5000, 1, '${okMx(5000, 30000)}')`).run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (2, 8001, 'B', 5000, 1, '${okMx(5000, 30000)}')`).run();
  const lines = [];
  for (const table of ['blind_box', 'blind_box_goods']) {
    const before = table === 'blind_box' ? db.prepare('SELECT COUNT(*) c FROM blind_box').get().c : slotCount();
    for (const [op, body] of [['import', { rows: [{ box_id: 8001, goods_name: 'X', rate: 1 }] }], ['delete', { id: 1 }], ['batchDelete', { ids: [1, 2] }]]) {
      const r = await call(SUPER, 'POST', `/admin/${table}/${op}`, body);
      assert.strictEqual(r.body && r.body.code, 403, `${table}/${op} 应 403，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
      assert.strictEqual(r.body.msg, 'ERR_PROTECTED_TABLE');
      const after = table === 'blind_box' ? db.prepare('SELECT COUNT(*) c FROM blind_box').get().c : slotCount();
      assert.strictEqual(after, before, `${table}/${op} 数据不变`);
      lines.push(`${table} ${op} -> 403`);
    }
  }
  t.diagnostic('盒表保护（403）：\n' + lines.join('\n'));
});

test('N03 create 槽位守卫真正生效：Σ≠10000 → 422 不落库；EV<price → 422；合规 → 200', async (t) => {
  // Σ≠10000（5000+5000+500=10500）
  const n0 = slotCount();
  let r = await call(SUPER, 'POST', '/admin/blind_box_goods/create', { box_id: 8001, goods_name: 'C', rate: 500, mx_meta: okMx(500, 10000) });
  assert.strictEqual(r.body && r.body.code, 422, 'create 破坏 Σ 应 422，实际 ' + JSON.stringify(r.body).slice(0, 100));
  assert.ok(String(r.body.msg).startsWith('ERR_EV_BELOW_PRICE'), 'msg 以 ERR_EV_BELOW_PRICE 开头');
  assert.strictEqual(slotCount(), n0, '不落库');
  t.diagnostic('blind_box_goods create Σ=10500 -> 422（不落库）');
  // EV < price（把一个槽位面值改低的新槽位 30000→7000：EV=(5000*30000+5000*30000+500*7000)/10000=30350？改用更直观：新槽位面值 100）
  r = await call(SUPER, 'POST', '/admin/blind_box_goods/create', { box_id: 8001, goods_name: 'D', rate: 0, mx_meta: okMx(0, 100) });
  // odds 0 的槽位对 Σ 无影响（10500 → 10000 恰好）… odds_bps 0 + 5000 + 5000 = 10000，EV=(30000*5000+30000*5000+100*0)/10000=30000 ≥ 29900 → 会 200；改为 odds 500 面 100：Σ=10500 已测。此处用「单独降低既有槽位面值」的方式测 EV：
  r = await call(SUPER, 'POST', '/admin/blind_box_goods/update', { id: 1, mx_meta: okMx(5000, 15000) });
  assert.strictEqual(r.body && r.body.code, 422, 'update 使 EV<price 应 422，实际 ' + JSON.stringify(r.body).slice(0, 120));
  assert.ok(String(r.body.msg).startsWith('ERR_EV_BELOW_PRICE'));
  t.diagnostic('blind_box_goods update EV=22500<29900 -> 422');
  // 合入后仍满足两条约束 → 200（odds_bps 0：Σ 保持 10000，EV=30000 ≥ 29900）
  r = await call(SUPER, 'POST', '/admin/blind_box_goods/create', { box_id: 8001, goods_name: 'E', rate: 0, mx_meta: okMx(0, 100) });
  assert.strictEqual(r.body && r.body.code, 200, 'create 合规槽位应 200，实际 ' + JSON.stringify(r.body).slice(0, 120));
  t.diagnostic('blind_box_goods create 合规（Σ=10000、EV≥price）-> 200');
});

test('N03 多 id 合并校验：两个 5000 bps 槽位同时改 100 bps → 422 且不变', async (t) => {
  const snap = JSON.stringify(db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = 8001 ORDER BY id').all());
  const r = await call(SUPER, 'POST', '/admin/blind_box_goods/batchUpdate', { ids: [1, 2], data: { mx_meta: okMx(100, 30000) } });
  assert.strictEqual(r.body && r.body.code, 422, '多 id 合并破坏 Σ 应 422，实际 ' + JSON.stringify(r.body).slice(0, 100));
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = 8001 ORDER BY id').all()), snap, '槽位不变');
  // 强化例（「逐个 id 校验都能过、合并后才破坏」）：两槽同时改面值 29800——
  // 逐 id 校验（另一槽取库内旧值 30000）EV=29900 ≥ 29900 会放行；合并后 EV=29800 < 29900 必须 422
  const r2 = await call(SUPER, 'POST', '/admin/blind_box_goods/batchUpdate', { ids: [1, 2], data: { mx_meta: okMx(5000, 29800) } });
  assert.strictEqual(r2.body && r2.body.code, 422, '合并 EV=29800<29900 应 422，实际 ' + JSON.stringify(r2.body).slice(0, 100));
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = 8001 ORDER BY id').all()), snap, '槽位不变');
  t.diagnostic('多 id 合并：同时改 100 bps -> 422；同时改面值 29800（逐 id 会过、合并 EV 缺 100）-> 422');
});

test('N03 新建盒子：带 status:1 与不带 status 都落库为 0（显式写入，不依赖表默认值）', async (t) => {
  const r1 = await call(SUPER, 'POST', '/admin/blind_box/create', { name: 'Nueva A', price: 99, status: 1 });
  assert.strictEqual(r1.body && r1.body.code, 200, 'create 盒子应 200');
  const id1 = r1.body.data.id;
  const r2 = await call(SUPER, 'POST', '/admin/blind_box/create', { name: 'Nueva B', price: 99 });
  const id2 = r2.body.data.id;
  const s1 = db.prepare('SELECT status FROM blind_box WHERE id = ?').get(id1).status;
  const s2 = db.prepare('SELECT status FROM blind_box WHERE id = ?').get(id2).status;
  assert.strictEqual(s1, 0, '带 status:1 的新盒子落库仍为 0，实际 ' + s1);
  assert.strictEqual(s2, 0, '不带 status 的新盒子落库为 0');
  t.diagnostic(`blind_box create(status:1) -> 200 落库 status=0（id=${id1}）；blind_box create(无 status) -> 落库 status=0（id=${id2}）`);
  // 空盒子上架：三个入口全部 422 且仍为下架
  for (const [entry, body] of [['update', { id: id1, status: 1 }], ['batchUpdate', { ids: [id1], data: { status: 1 } }], ['batchStatus', { ids: [id1], status: 1 }]]) {
    const r = await call(SUPER, 'POST', '/admin/blind_box/' + entry, body);
    assert.strictEqual(r.body && r.body.code, 422, `空盒子经 ${entry} 上架应 422`);
    assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = ?').get(id1).status, 0, `${entry} 后仍为下架`);
  }
  t.diagnostic('上架判据（无槽位/缺盒价）：update -> 422、batchUpdate -> 422、batchStatus -> 422，status 均保持 0');
  // batchStatus 同时上架两只、其中一只不合规 → 422，两只都不变
  db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8100, 'Bien', 100, 0, '{\"mx\":{\"price_cents\":10000}}')").run();
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (10, 8100, 'X', 10000, 1, '${okMx(10000, 30000)}')`).run();
  const before = JSON.stringify(db.prepare('SELECT id, status FROM blind_box WHERE id IN (?, ?) ORDER BY id').all(id1, 8100));
  const rb = await call(SUPER, 'POST', '/admin/blind_box/batchStatus', { ids: [id1, 8100], status: 1 });
  assert.strictEqual(rb.body && rb.body.code, 422, '批量上架含不合规应 422');
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, status FROM blind_box WHERE id IN (?, ?) ORDER BY id').all(id1, 8100)), before, '两只盒子状态都不变');
  t.diagnostic('batchStatus 双盒上架（一只缺槽位）-> 422，两只均保持下架');
  // 给 id1 配齐合规槽位与盒价后上架 → 200
  db.prepare("UPDATE blind_box SET extra_config = '{\"mx\":{\"price_cents\":29900}}' WHERE id = ?").run(id1); // N06：29900 使回收后期望达标（30000×0.92=27600 ≤ 28405）
  db.prepare(`INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (11, ?, 'OK', 10000, 1, '${okMx(10000, 30000)}')`).run(id1);
  const rok = await call(SUPER, 'POST', '/admin/blind_box/update', { id: id1, status: 1 });
  assert.strictEqual(rok.body && rok.body.code, 200, '配齐后上架应 200，实际 ' + JSON.stringify(rok.body).slice(0, 120));
  assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = ?').get(id1).status, 1, '上架后 status=1');
  t.diagnostic('上架（槽位齐+Σ=10000+EV≥price）经 update -> 200，status=1');
  // 上架时 Σ≠10000 → 422（把 8100 的概率改坏再上架）
  db.prepare(`UPDATE blind_box_goods SET mx_meta = ? WHERE id = 10`).run(okMx(9000, 30000));
  const rs = await call(SUPER, 'POST', '/admin/blind_box/batchStatus', { ids: [8100], status: 1 });
  assert.strictEqual(rs.body && rs.body.code, 422, 'Σ=9000 上架应 422');
  assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8100').get().status, 0, '8100 仍为下架');
  // 缺盒价 → 422
  db.prepare(`UPDATE blind_box_goods SET mx_meta = ? WHERE id = 10`).run(okMx(10000, 30000));
  db.prepare("UPDATE blind_box SET extra_config = '{}' WHERE id = 8100").run();
  const rn = await call(SUPER, 'POST', '/admin/blind_box/batchUpdate', { ids: [8100], data: { status: 1 } });
  assert.strictEqual(rn.body && rn.body.code, 422, '缺盒价上架应 422');
  assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8100').get().status, 0, '8100 仍为下架');
  t.diagnostic('上架判据（Σ=9000 -> 422；缺盒价 -> 422）');
  // 把在售盒子下架 → 200（不触发守卫）
  const roff = await call(SUPER, 'POST', '/admin/blind_box/update', { id: 8001, status: 0 });
  assert.strictEqual(roff.body && roff.body.code, 200, '下架应 200');
  t.diagnostic('blind_box update status:0（下架）-> 200');
});

test('N03 下架盒子的槽位改坏 EV → 422；boxmeta 对下架盒照常且不改在售状态', async () => {
  // 8001 已被上一用例下架（status 0），槽位仍在：把一只槽位面值改到 EV<price
  const before = JSON.stringify(db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = 8001 ORDER BY id').all());
  const r = await call(SUPER, 'POST', '/admin/blind_box_goods/update', { id: 1, mx_meta: okMx(5000, 5000) });
  assert.strictEqual(r.body && r.body.code, 422, '下架盒改价使 EV<price 应 422，实际 ' + JSON.stringify(r.body).slice(0, 120));
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE box_id = 8001 ORDER BY id').all()), before, '数据不变');
  // boxmeta 合法保存：price 10000、槽位 1 面 30000（bets 5000）→ EV=15000 ≥ 10000
  const rb = await call(SUPER, 'POST', '/admin/boxmeta/8001', { price_cents: 29900, items: [ // N06：盒价 29900 使 recEV 27600 ≤ 28405
    { bg_id: 1, odds_bps: 5000, value_cents: 30000 },
    { bg_id: 2, odds_bps: 5000, value_cents: 30000 },
  ] });
  assert.strictEqual(rb.body && rb.body.code, 200, 'boxmeta 合法保存应 200，实际 ' + JSON.stringify(rb.body).slice(0, 160));
  assert.strictEqual(db.prepare('SELECT status FROM blind_box WHERE id = 8001').get().status, 0, 'boxmeta 不改在售状态');
});

test('N03 无权限账号：member/update 403 且审计原因为权限；capabilities 与需求 8 一致', async (t) => {
  const n0 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  const r = await call(RO, 'POST', '/admin/member/update', { id: 9001, nickname: 'Hacked' });
  assert.strictEqual(r.body && r.body.code, 403, '无权限账号应 403');
  assert.strictEqual(db.prepare('SELECT nickname FROM member WHERE id = 9001').get().nickname, 'VictorN01', '数据不变');
  const logs = db.prepare('SELECT action, details FROM admin_audit_log WHERE id > ? ORDER BY id DESC LIMIT 1').get(n0);
  assert.strictEqual(logs.action, 'permission_denied', '审计 action 应为 permission_denied，实际 ' + logs.action);
  // capabilities：盒表不再含 import/delete/batchDelete
  const cap = await call(SUPER, 'GET', '/admin/blind_box_goods/capabilities');
  const ops = cap.body.data.operations;
  assert.ok(!ops.includes('import') && !ops.includes('delete') && !ops.includes('batchDelete'), '盒表 capabilities 不应含 import/delete/batchDelete: ' + JSON.stringify(ops));
  const capBox = await call(SUPER, 'GET', '/admin/blind_box/capabilities');
  assert.ok(!capBox.body.data.operations.includes('import') && !capBox.body.data.operations.includes('delete'), 'blind_box capabilities 同样');
  // 普通表的 capabilities 不受影响
  const capM = await call(SUPER, 'GET', '/admin/member/capabilities');
  assert.ok(capM.body.data.operations.includes('import'), 'member capabilities 照常含 import');
});

test('N03 清理：停掉临时应用', async () => {
  if (server) server.close();
  server = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
