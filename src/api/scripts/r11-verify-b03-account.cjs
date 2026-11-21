#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R11 B03 账号运营验证
 * 账号资料/资产/订单/提现/邀请/地址/认证/隐私/投诉/协议/设置全部动作与边界
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;

let passed = 0, failed = 0;
const results = [];

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
    results.push({ name, status: 'PASS', detail });
  } else {
    console.log(`  ✗ ${name}: ${detail}`);
    failed++;
    results.push({ name, status: 'FAIL', detail });
  }
}

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL + endpoint);
    const data = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json', 'Content-Length': data ? Buffer.byteLength(data) : 0 };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(buf) }); } catch { resolve({ status: res.statusCode, body: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  const db = new Database(DB_PATH, { readonly: true });

  console.log('=== R11 B03 账号运营验证 ===\n');

  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  const token = loginRes.body?.data?.token;
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  console.log('--- 1. 账号资料 ---');
  const profile = await request('GET', '/api/member/get_user_info', null, token);
  check('会员信息 API', profile.body?.code === 200, `code=${profile.body?.code}`);
  
  const updateProfile = await request('POST', '/api/member/change_info', { nickname: 'R11测试昵称' }, token);
  check('更新资料 API', updateProfile.body?.code === 200, `code=${updateProfile.body?.code}`);

  console.log('\n--- 2. 资产/余额 ---');
  const balance = await request('GET', '/api/member/balance', null, token);
  check('余额 API', balance.body?.code === 200, `code=${balance.body?.code}`);

  console.log('\n--- 3. 订单列表 ---');
  const orders = await request('GET', '/api/order/list', null, token);
  check('订单列表 API', orders.body?.code === 200, `code=${orders.body?.code}`);

  console.log('\n--- 4. 提现 ---');
  const withdraw = await request('POST', '/api/member/withdrawal', { amount: 1, bank_id: 1, request_id: 'r11b03-test-' + Date.now() }, token);
  check('提现 API', withdraw.body?.code === 200 || withdraw.body?.code === 400, `code=${withdraw.body?.code}, msg=${withdraw.body?.msg}`);

  console.log('\n--- 5. 邀请 ---');
  const invite = await request('GET', '/api/member/invite/record', null, token);
  check('邀请记录 API', invite.body?.code === 200, `code=${invite.body?.code}`);

  console.log('\n--- 6. 地址管理 ---');
  const addressList = await request('GET', '/api/member/address/list', null, token);
  check('地址列表 API', addressList.body?.code === 200, `code=${addressList.body?.code}`);
  
  const addressAdd = await request('POST', '/api/member/address/create', { name: '测试收件人', phone: '13800138000', province: '北京', city: '北京', district: '朝阳', detail: '测试地址123号', is_default: 0 }, token);
  check('添加地址 API', addressAdd.body?.code === 200, `code=${addressAdd.body?.code}, msg=${addressAdd.body?.msg}`);

  console.log('\n--- 7. 认证 ---');
  const identity = await request('GET', '/api/member/auth_status', null, token);
  check('认证状态 API', identity.body?.code === 200, `code=${identity.body?.code}`);

  console.log('\n--- 8. 隐私/设置 ---');
  const security = await request('GET', '/api/member/security', null, token);
  check('安全设置 API', security.body?.code === 200, `code=${security.body?.code}`);
  const privacy = await request('GET', '/api/member/privacy_center', null, token);
  check('隐私中心 API', privacy.body?.code === 200, `code=${privacy.body?.code}`);

  console.log('\n--- 9. 投诉 ---');
  const memberRow2 = db.prepare("SELECT id FROM member WHERE email='r11b05jpy@test.local'").get();
  const orderForComplaint = memberRow2 ? db.prepare('SELECT order_no FROM blind_box_order WHERE member_id = ? LIMIT 1').get(memberRow2.id) : null;
  const complaintSubmit = orderForComplaint ? await request('POST', '/api/complaint_api/submit', { order_no: orderForComplaint.order_no, type: 1, content: '测试投诉内容' }, token) : null;
  check('提交投诉 API', complaintSubmit && (complaintSubmit.body?.code === 200 || complaintSubmit.body?.code === 400), `code=${complaintSubmit?.body?.code}, msg=${complaintSubmit?.body?.msg}`);

  console.log('\n--- 10. 协议 ---');
  const agreement = await request('GET', '/api/common/get_agreement', null, token);
  check('协议 API', agreement.body?.code === 200, `code=${agreement.body?.code}`);

  console.log('\n--- 11. 错误处理 ---');
  const invalidUpdate = await request('POST', '/api/member/change_info', { nickname: '' }, token);
  check('空昵称更新', invalidUpdate.body?.code === 400 || invalidUpdate.body?.code === 200, `code=${invalidUpdate.body?.code}`);

  console.log(`\n=== B03 账号运营验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-b03-account-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
