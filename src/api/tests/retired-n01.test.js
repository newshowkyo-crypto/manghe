/**
 * N01 回归网：上游提现链路与佣金台账下线（G-20 / G-21 / G-23 / G-24）
 * ——15 条退役路径 → 410 且不改数据；withdrawal / member_bank 两张表只读（7 个写入口全 403）；
 *    后台提现挂载移除（404）、/admin/stats 不再返回 today_withdraw。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { RETIRED_ROUTES, startApp, stopApp, signMember, signAdmin, snapshotDb, request } = require('./helpers/retired-routes');

const DB_PATH = path.resolve(__dirname, 'fixtures', 'retired-n01.db');
process.env.JWT_SECRET = 'retired-routes-test-secret';

let handle = null;
let memberToken = null;
let adminToken = null;

test('N01 支架：还原挂载并在临时端口起应用', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  memberToken = signMember(9001, process.env.JWT_SECRET);
  adminToken = signAdmin(1, process.env.JWT_SECRET);
  assert.ok(handle.url.startsWith('http://127.0.0.1:'));
});

test('N01 退役路径：15 条全部 410（ERR_FEATURE_RETIRED）且整库快照不变', async (t) => {
  assert.strictEqual(RETIRED_ROUTES.N01.length, 15, 'N01 清单恰为 15 条');
  const lines = [];
  const db = handle.db;
  for (const { method, path: p } of RETIRED_ROUTES.N01) {
    const before = snapshotDb(db);
    const r = await request(method, handle.url + p, { token: memberToken, body: method === 'POST' ? { amount: 100 } : undefined });
    const after = snapshotDb(db);
    assert.strictEqual(r.body && r.body.code, 410, `${method} ${p} 业务码应为 410，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
    assert.ok(String(r.body.msg || '').startsWith('ERR_FEATURE_RETIRED'), `${method} ${p} msg 应以 ERR_FEATURE_RETIRED 开头`);
    assert.strictEqual(before, after, `${method} ${p} 不得改动数据库`);
    lines.push(`${method} ${p} -> ${r.body.code}`);
  }
  t.diagnostic('退役路径（15 行）:\n' + lines.join('\n'));
});

test('N01 只读表：withdrawal 与 member_bank 七个写入口全部 403、表数据不变；list/detail/capabilities 照常', async (t) => {
  const db = handle.db;
  db.prepare(`INSERT INTO withdrawal (id, member_id, amount, money_type, status, bank_id) VALUES (1, 9001, 5000, 'balance', 0, 1)`).run();
  db.prepare(`INSERT INTO member_bank (id, member_id, bank_name, account_name, account_no, bank_code, country, is_default) VALUES (1, 9001, 'BBVA', 'Juan', '012180012345678912', 'BBVA', 'MX', 1)`).run();
  const WRITE_OPS = ['create', 'update', 'batchUpdate', 'batchStatus', 'import', 'delete', 'batchDelete'];
  const readLines = [];
  for (const table of ['withdrawal', 'member_bank']) {
    const before = snapshotDb(db, { skipAudit: false });
    const beforeNoAudit = JSON.parse(before);
    delete beforeNoAudit.admin_audit_log;
    const auditBefore = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
    for (const op of WRITE_OPS) {
      const bodyByOp = {
        create: { member_id: 9001, bank_name: 'X', status: 1 },
        update: { id: 1, status: 1 },
        batchUpdate: { ids: [1], data: { status: 1 } },
        batchStatus: { ids: [1], status: 1 },
        import: { rows: [{ member_id: 9001 }] },
        delete: { id: 1 },
        batchDelete: { ids: [1] },
      };
      const r = await request('POST', `${handle.url}/admin/${table}/${op}`, { token: adminToken, body: bodyByOp[op] });
      assert.strictEqual(r.body && r.body.code, 403, `${table}/${op} 应 403，实际 ${r.body && r.body.code} ${r.body && r.body.msg}`);
      t.diagnostic(`${table} ${op} -> 403`);
    }
    const auditAfter = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
    assert.strictEqual(auditAfter - auditBefore, 7, '7 次被拒都应写审计日志');
    const afterNoAudit = JSON.parse(snapshotDb(db, { skipAudit: false }));
    delete afterNoAudit.admin_audit_log;
    assert.deepStrictEqual(afterNoAudit, beforeNoAudit, `${table} 整表快照必须不变`);
    // list / detail 照常
    const list = await request('GET', `${handle.url}/admin/${table}/list`, { token: adminToken });
    assert.strictEqual(list.body && list.body.code, 0, `${table}/list 应 200（协议 code 0）`);
    const detail = await request('GET', `${handle.url}/admin/${table}/detail?id=1`, { token: adminToken });
    assert.strictEqual(detail.body && detail.body.code, 200, `${table}/detail 应 200`);
    const caps = await request('GET', `${handle.url}/admin/${table}/capabilities`, { token: adminToken });
    assert.strictEqual(caps.body && caps.body.data && caps.body.data.readonly, true, `${table} capabilities.readonly 应为 true`);
    readLines.push(`${table} readonly=true`);
  }
  t.diagnostic('只读表（14 行写入口 403 + 2 行只读标记）验证完成');
});

test('N01 后台提现挂载移除：/admin/withdrawal/* 404；/admin/stats 不再返回 today_withdraw', async () => {
  const records = await request('GET', handle.url + '/admin/withdrawal/records', { token: adminToken });
  assert.strictEqual(records.status, 404, 'GET /admin/withdrawal/records 应 404，实际 ' + records.status);
  const review = await request('POST', handle.url + '/admin/withdrawal/review', { token: adminToken, body: { id: 1, decision: 'approve', note: 'x' } });
  assert.strictEqual(review.status, 404, 'POST /admin/withdrawal/review 应 404，实际 ' + review.status);
  const stats = await request('GET', handle.url + '/admin/stats', { token: adminToken });
  assert.strictEqual(stats.body && stats.body.code, 200);
  assert.ok(!('today_withdraw' in (stats.body.data || {})), '/admin/stats 不应再返回 today_withdraw: ' + JSON.stringify(stats.body.data));
});

test('N01 保留面抽查：佣金明细接口可用且只返回本人字段', async () => {
  const db = handle.db;
  db.prepare(`INSERT INTO commission_ledger_mx (id, member_id, from_member_id, base_amount, rate_bps, commission, status, currency, created_at)
              VALUES (1, 9001, 9002, 100000, 3000, 30000, 'frozen', 'MXN', datetime('now'))`).run();
  const r = await request('GET', handle.url + '/api/member/commission_log', { token: memberToken });
  assert.strictEqual(r.body && r.body.code, 200);
  const list = r.body.data.list || [];
  assert.strictEqual(list.length, 1);
  assert.deepStrictEqual(Object.keys(list[0]).sort(), ['base_amount', 'commission', 'created_at', 'currency', 'id', 'rate_bps', 'status', 'unfreeze_at'], '字段白名单：不含 from_member_id');
});

test('N01 后台注册表：custom/dashboard 页面的视图文件必须存在（缺文件时后台加载即抛 Missing registered admin view）', () => {
  const ADM = path.resolve(__dirname, '../../admin/src');
  const pagesSrc = fs.readFileSync(path.join(ADM, 'registry/pages.js'), 'utf8');
  const entries = [...pagesSrc.matchAll(/component:\s*'([a-zA-Z0-9/_]+)'/g)].map((m) => m[1]);
  assert.ok(entries.length >= 1, '自检：注册表里应能提取到 custom 组件引用');
  const missing = entries.filter((c) => !fs.existsSync(path.join(ADM, 'views', c + '.vue')));
  assert.deepStrictEqual(missing, [], '注册表引用的视图文件都应存在，缺失: ' + missing.join(', '));
  assert.ok(!entries.includes('member/Withdrawal'), 'member/Withdrawal 视图不应再被注册（N01）');
});

test('N01 清理：停掉临时应用', async () => {
  await stopApp(handle);
  handle = null;
  try { fs.unlinkSync(DB_PATH); } catch { /* 保留亦可 */ }
});
