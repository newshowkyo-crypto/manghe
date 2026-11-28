/**
 * LOOP-K N49 回归网之二：登录锁定 + 令牌 12h + 管理员改密（G-82/G-26）
 * 锁定按用户名独立计数；时钟可注入（子进程验证）；三类审计行；通用写入口 admin.password 400；改密全链。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const bcrypt = require('bcryptjs');
const { API_DIR } = require('./helpers/repo-paths'); // L04：jwt 从本 api 的依赖树解析，路径从检出位置推导

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n49-lock-'));
process.env.JWT_SECRET = 'n49-lock-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

// 子进程探测脚本：完整走一遍锁定/时钟/清零/改密（锁状态在内存里，跨进程隔离）
const PROBE = `
process.env.JWT_SECRET='n49-lock-secret-16+;';
const { startApp, stopApp, request, signAdmin } = require(${JSON.stringify(path.resolve(__dirname, 'helpers/retired-routes').replace(/\\/g, '/'))});
const bcrypt = require(${JSON.stringify(require.resolve('bcryptjs'))});
(async () => {
  const phase = process.argv[2];
  const h = await startApp({ dbPath: ${JSON.stringify(path.join(TMP, 'probe.db').replace(/\\/g, '/'))} + '-' + phase });
  const db = h.db;
  const base = h.url;
  if (phase === 'clock') {
    // 阶段一：NOW=T0，连错 5 次 → 正确口令也 429
    db.prepare("INSERT INTO auth_group (id,name,rules,status) VALUES (9,'g9','[\\"*\\"]',1)").run();
    db.prepare('INSERT INTO admin (id,username,password,group_id,status) VALUES (9, ?, ?, 9, 1)').run('root9', bcrypt.hashSync('ok-pass-12345',10));
    for (let i=0;i<5;i++) await request('POST', base+'/admin/login', {body:{username:'root9',password:'bad'}});
    const l1 = await request('POST', base+'/admin/login', {body:{username:'root9',password:'ok-pass-12345'}});
    console.log('LOCKED=' + (l1.status===429 && String(l1.body.msg).startsWith('ERR_ADMIN_LOCKED')));
    await stopApp(h);
  } else if (phase === 'clock2') {
    // 阶段二：NOW=T0+16min（新进程；计数内存不共享——用注入时钟在【同一进程】里模拟全周期）
    db.prepare("INSERT INTO auth_group (id,name,rules,status) VALUES (9,'g9','[\\"*\\"]',1)").run();
    db.prepare('INSERT INTO admin (id,username,password,group_id,status) VALUES (9, ?, ?, 9, 1)').run('root9', bcrypt.hashSync('ok-pass-12345',10));
    for (let i=0;i<5;i++) await request('POST', base+'/admin/login', {body:{username:'root9',password:'bad'}});
    process.env.N49_ADMIN_LOCK_NOW = String(Number(process.env.N49_ADMIN_LOCK_NOW) + 16*60*1000);
    const l2 = await request('POST', base+'/admin/login', {body:{username:'root9',password:'ok-pass-12345'}});
    console.log('RECOVERED=' + (l2.status===200 && l2.body.code===200));
    await stopApp(h);
  } else if (phase === 'reset') {
    db.prepare("INSERT INTO auth_group (id,name,rules,status) VALUES (8,'g8','[\\"*\\"]',1)").run();
    db.prepare('INSERT INTO admin (id,username,password,group_id,status) VALUES (8, ?, ?, 8, 1)').run('root8', bcrypt.hashSync('ok-pass-12345',10));
    for (let i=0;i<3;i++) await request('POST', base+'/admin/login', {body:{username:'root8',password:'bad'}});
    await request('POST', base+'/admin/login', {body:{username:'root8',password:'ok-pass-12345'}});
    for (let i=0;i<4;i++) await request('POST', base+'/admin/login', {body:{username:'root8',password:'bad'}});
    const r = await request('POST', base+'/admin/login', {body:{username:'root8',password:'ok-pass-12345'}});
    console.log('RESET_WORKS=' + (r.body && r.body.code===200));
    const rows = db.prepare("SELECT action, details, admin_username FROM admin_audit_log WHERE action LIKE 'login%'").all();
    const counts = {};
    for (const row of rows) counts[row.action] = (counts[row.action]||0)+1;
    console.log('AUDIT=' + JSON.stringify(counts));
    console.log('NO_PASS=' + String(!rows.some(x => JSON.stringify(x).includes('ok-pass-12345'))));
    await stopApp(h);
  } else if (phase === 'pwd') {
    db.prepare('UPDATE admin SET password = ? WHERE id = 1').run(bcrypt.hashSync('old-pass-123456',10));
    const old = signAdmin(1, process.env.JWT_SECRET);
    const before = db.prepare('SELECT password FROM admin WHERE id=1').get().password;
    const bad = await request('POST', base+'/admin/password/change', {token:old, body:{old_password:'wrong', new_password:'new-pass-123456'}});
    console.log('BAD_REJ=' + (bad.status>=400 || (bad.body && bad.body.code>=400)));
    console.log('HASH_SAME=' + (db.prepare('SELECT password FROM admin WHERE id=1').get().password===before));
    const upd = await request('POST', base+'/admin/admin/update', {token:old, body:{id:1, nickname:'X', password:'hack'}});
    console.log('UPD_REJ=' + (upd.body && upd.body.code===400 && upd.body.msg==='ERR_FIELD_NOT_WRITABLE'));
    console.log('NICK_SAME=' + (db.prepare('SELECT nickname FROM admin WHERE id=1').get().nickname!=='X'));
    const ok = await request('POST', base+'/admin/password/change', {token:old, body:{old_password:'old-pass-123456', new_password:'new-pass-123456'}});
    console.log('CHG_OK=' + (ok.body && ok.body.code===200));
    const newTok = ok.body.data.token;
    const oldUse = await request('GET', base+'/admin/dashboard/stats', {token:old});
    console.log('OLD_DEAD=' + (oldUse.status===401));
    const newUse = await request('GET', base+'/admin/dashboard/stats', {token:newTok});
    console.log('NEW_OK=' + (newUse.body && newUse.body.code===200));
    const l1 = await request('POST', base+'/admin/login', {body:{username:'root',password:'old-pass-123456'}});
    console.log('OLD_LOGIN=' + (l1.body.code!==200));
    const l2 = await request('POST', base+'/admin/login', {body:{username:'root',password:'new-pass-123456'}});
    console.log('NEW_LOGIN=' + (l2.body.code===200));
    const bu = await request('POST', base+'/admin/admin/batchUpdate', {token:newTok, body:{ids:[1], data:{password:'x2'}}});
    console.log('BU_REJ=' + (bu.body && bu.body.code!==200)); // L48：admin 批量整体封禁 403 ERR_ADMIN_BULK_FORBIDDEN（此前 N49 列级 400）
    const im = await request('POST', base+'/admin/admin/import', {token:newTok, body:{rows:[{username:'n1', password:'x3'}]}});
    console.log('IM_REJ=' + (im.body && im.body.code!==200)); // L48：admin 导入封禁 403（同上）
    const dec = require(require.resolve('jsonwebtoken', { paths: [${JSON.stringify(API_DIR)}]})).decode(newTok);
    console.log('JWT12H=' + (dec.exp - dec.iat <= 43200));
    await stopApp(h);
  }
  process.exit(0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
`;

function probe(phase, env = {}) {
  const file = path.join(TMP, 'probe-' + phase + '.cjs');
  fs.writeFileSync(file, PROBE);
  const { execFileSync } = require('child_process');
  return execFileSync(process.execPath, [file, phase], { encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env } });
}

test('N49-lock 连续失败 5 次 → 第 6 次正确口令也 429 ERR_ADMIN_LOCKED（独立进程）', () => {
  const out = probe('clock');
  assert.ok(out.includes('LOCKED=true'), '锁定生效（输出: ' + out.slice(0, 300) + '）');
});

test('N49-lock 时钟可注入：拨过 15 分钟后恢复登录', () => {
  const out = probe('clock2', { N49_ADMIN_LOCK_NOW: String(1000000000000) });
  assert.ok(out.includes('RECOVERED=true'), '时钟拨过锁定期恢复（输出: ' + out.slice(0, 300) + '）');
});

test('N49-lock 中途成功清零；审计三类且不含口令', () => {
  const out = probe('reset');
  assert.ok(out.includes('RESET_WORKS=true'), '成功清零（' + out.slice(0, 300) + '）');
  const m = out.match(/AUDIT=(\{[^\}]*\})/);
  const counts = JSON.parse(m[1]);
  assert.ok((counts.login_failed || 0) >= 7, '失败审计 ≥7');
  assert.ok((counts.login_success || 0) >= 2, '成功审计 ≥2');
  assert.strictEqual(counts.login_locked || 0, 0, '清零生效无锁定');
  assert.ok(out.includes('NO_PASS=true'), '审计不含口令');
});

test('N49-lock 改密全链 + 通用入口 admin.password 400 + 令牌 12h', () => {
  const out = probe('pwd');
  for (const k of ['BAD_REJ=true', 'HASH_SAME=true', 'UPD_REJ=true', 'NICK_SAME=true', 'CHG_OK=true', 'OLD_DEAD=true', 'NEW_OK=true', 'OLD_LOGIN=true', 'NEW_LOGIN=true', 'BU_REJ=true', 'IM_REJ=true', 'JWT12H=true']) {
    assert.ok(out.includes(k), k + '（输出: ' + out.slice(0, 500) + '）');
  }
});
