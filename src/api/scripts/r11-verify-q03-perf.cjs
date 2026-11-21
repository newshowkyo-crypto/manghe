#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R11 Q03 性能验证
 * API P95 响应时间、请求吞吐量、包体大小检查
 */
const http = require('http');
const path = require('path');
const fs = require('fs');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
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
    const start = Date.now();
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        const elapsed = Date.now() - start;
        try { resolve({ status: res.statusCode, body: JSON.parse(buf), elapsed, size: buf.length }); } catch { resolve({ status: res.statusCode, body: buf, elapsed, size: buf.length }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function measureApi(token, endpoint, label, iterations = 20) {
  const times = [];
  let errors = 0;
  for (let i = 0; i < iterations; i++) {
    try {
      const res = await request('GET', endpoint, null, token);
      if (res.status === 200) times.push(res.elapsed);
      else errors++;
    } catch (e) {
      errors++;
    }
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)] ?? null;
  const p95 = times[Math.floor(times.length * 0.95)] ?? null;
  const p99 = times[Math.floor(times.length * 0.99)] ?? null;
  const avg = times.reduce((a, b) => a + b, 0) / (times.length || 1);
  console.log(`  ${label}: p50=${p50}ms, p95=${p95}ms, p99=${p99}ms, avg=${avg.toFixed(1)}ms, errors=${errors}`);
  return { p50, p95, p99, avg, errors, samples: times.length };
}

async function main() {
  console.log('=== R11 Q03 性能验证 ===\n');

  // 尝试登录已有账号，失败则注册
  let loginRes = await request('POST', '/api/login/account_login', { account: '18800000001', password: 'test123456' });
  let token = loginRes.body?.data?.token;
  if (!token) {
    // 尝试注册
    const account = 'r12perf' + Date.now();
    const registerRes = await request('POST', '/api/login/account_register', { account, password: 'test123456' });
    console.log('注册: ' + JSON.stringify(registerRes.body));
    loginRes = await request('POST', '/api/login/account_login', { account, password: 'test123456' });
    token = loginRes.body?.data?.token;
  }
  console.log('登录: ' + (token ? '成功' : '失败') + '\n');

  console.log('--- 1. API 响应时间 ---');
  const boxList = await measureApi(token, '/api/box/list', 'box/list');
  check('box/list 样本数 > 0', boxList.samples > 0, `samples=${boxList.samples}`);
  check('box/list P95 < 500ms', boxList.p95 !== null && boxList.p95 < 500, `p95=${boxList.p95}ms`);
  check('box/list 错误率 < 10%', boxList.errors < 2, `errors=${boxList.errors}/${boxList.samples}`);

  const goodsList = await measureApi(token, '/api/goods/list', 'goods/list');
  check('goods/list 样本数 > 0', goodsList.samples > 0, `samples=${goodsList.samples}`);
  check('goods/list P95 < 500ms', goodsList.p95 !== null && goodsList.p95 < 500, `p95=${goodsList.p95}ms`);

  const memberInfo = await measureApi(token, '/api/member/get_user_info', 'member/info');
  check('member/info 样本数 > 0', memberInfo.samples > 0, `samples=${memberInfo.samples}`);
  check('member/info P95 < 300ms', memberInfo.p95 !== null && memberInfo.p95 < 300, `p95=${memberInfo.p95}ms`);

  const orderList = await measureApi(token, '/api/order/list', 'order/list');
  check('order/list 样本数 > 0', orderList.samples > 0, `samples=${orderList.samples}`);
  check('order/list P95 < 500ms', orderList.p95 !== null && orderList.p95 < 500, `p95=${orderList.p95}ms`);

  console.log('\n--- 2. 并发性能 ---');
  const concurrentStart = Date.now();
  const concurrentRequests = [];
  for (let i = 0; i < 20; i++) {
    concurrentRequests.push(request('GET', '/api/box/list', null, token));
  }
  const concurrentResults = await Promise.all(concurrentRequests);
  const concurrentElapsed = Date.now() - concurrentStart;
  const concurrentSuccess = concurrentResults.filter(r => r.status === 200).length;
  console.log(`  20 并发请求: 总耗时=${concurrentElapsed}ms, 成功=${concurrentSuccess}/20`);
  check('并发成功率 > 90%', concurrentSuccess >= 18, `success=${concurrentSuccess}/20`);
  check('并发总耗时 < 3s', concurrentElapsed < 3000, `elapsed=${concurrentElapsed}ms`);

  console.log('\n--- 3. 包体大小 ---');
  const h5Dist = path.resolve(__dirname, '../../../src/h5/dist');
  if (fs.existsSync(h5Dist)) {
    const assetsDir = path.join(h5Dist, 'assets');
    if (fs.existsSync(assetsDir)) {
      const files = fs.readdirSync(assetsDir);
      const jsFiles = files.filter(f => f.endsWith('.js'));
      const cssFiles = files.filter(f => f.endsWith('.css'));
      
      let totalJsSize = 0;
      let totalCssSize = 0;
      for (const f of jsFiles) {
        totalJsSize += fs.statSync(path.join(assetsDir, f)).size;
      }
      for (const f of cssFiles) {
        totalCssSize += fs.statSync(path.join(assetsDir, f)).size;
      }
      
      const totalJsKB = (totalJsSize / 1024).toFixed(1);
      const totalCssKB = (totalCssSize / 1024).toFixed(1);
      console.log(`  JS: ${jsFiles.length} 文件, ${totalJsKB} KB`);
      console.log(`  CSS: ${cssFiles.length} 文件, ${totalCssKB} KB`);
      
      check('JS 总大小 < 2MB', totalJsSize < 2 * 1024 * 1024, `${totalJsKB} KB`);
      check('CSS 总大小 < 500KB', totalCssSize < 500 * 1024, `${totalCssKB} KB`);
    }
  }

  console.log('\n--- 4. 数据库查询性能 ---');
  const dbPath = path.resolve(__dirname, '../../../docs/evidence', RUN_ID, 'runtime.db');
  const Database = require('better-sqlite3');
  const db = new Database(dbPath, { readonly: true });
  
  const queryStart = Date.now();
  const boxes = db.prepare('SELECT * FROM blind_box WHERE status = 1 LIMIT 20').all();
  const queryElapsed = Date.now() - queryStart;
  console.log(`  blind_box 查询: ${queryElapsed}ms, rows=${boxes.length}`);
  check('blind_box 查询 < 50ms', queryElapsed < 50, `${queryElapsed}ms`);
  
  const orderStart = Date.now();
  const orders = db.prepare('SELECT * FROM blind_box_order LIMIT 20').all();
  const orderElapsed = Date.now() - orderStart;
  console.log(`  blind_box_order 查询: ${orderElapsed}ms, rows=${orders.length}`);
  check('blind_box_order 查询 < 50ms', orderElapsed < 50, `${orderElapsed}ms`);

  db.close();

  console.log(`\n=== Q03 性能验证结果: ${passed}/${passed + failed} ===`);
  
  const resultFile = path.join(EVIDENCE_DIR, 'r11-q03-perf-results.json');
  fs.writeFileSync(resultFile, JSON.stringify({ passed, failed, total: passed + failed, boxList, goodsList, memberInfo, orderList, results }, null, 2));
  console.log(`结果已保存: ${resultFile}`);
  
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
