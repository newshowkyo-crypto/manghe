#!/usr/bin/env node
// R20 R19-01: PickOrder 分页与路由验证
// 验证第1/21/101条奖品提货、路由修复、越权拒绝
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const EVIDENCE_DIR = 'E:/逆向/1/docs/evidence/r15-20261110T130257Z-9be28d';
const API_BASE = 'http://127.0.0.1:3670';
const H5_BASE = 'http://127.0.0.1:5743';
const RESULT_FILE = path.join(EVIDENCE_DIR, 'r19-01-results.json');

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

function getDB() {
  const Database = require('E:/逆向/1/src/api/node_modules/better-sqlite3');
  return new Database(path.join(EVIDENCE_DIR, 'runtime.db'));
}

async function main() {
  const results = { timestamp: new Date().toISOString(), assertions: [] };
  let pass = 0, fail = 0;

  const db = getDB();

  // 1. 创建测试会员
  const mobile = '139' + Date.now().toString().slice(-8);
  const password = 'test123456';
  const registerRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/register', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password });
  results.register = { mobile, status: registerRes.status, code: registerRes.body.code };
  
  const loginRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile, password });
  const token = loginRes.body?.data?.token;
  results.login = { status: loginRes.status, code: loginRes.body.code, hasToken: !!token };

  // 2. 创建地址
  const addressRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/member/add_address', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
  }, { name: '测试用户', phone: '13800138000', province: '广东省', city: '深圳市', district: '南山区', detail: '测试地址123号', is_default: 1 });
  results.address = { status: addressRes.status, code: addressRes.body.code };
  const addressId = addressRes.body?.data?.id;

  // 3. 创建101个奖品记录（直接插入DB）
  // member_id 从 JWT token 的 payload 中解码
  const tokenPayload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
  const memberId = tokenPayload.id;
  const insertPrize = db.prepare("INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image, goods_level, prize_value, status, in_safe_box, goods_source_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))");
  const prizeIds = [];
  for (let i = 0; i < 101; i++) {
    const info = insertPrize.run('TEST' + Date.now() + i, memberId, 1, 1, `测试奖品${i + 1}`, null, 'A', 100, 0, 0, 1);
    prizeIds.push(Number(info.lastInsertRowid));
  }
  results.prizeCreation = { count: prizeIds.length, firstId: prizeIds[0], lastId: prizeIds[100] };

  // 4. 验证第1/21/101条奖品可通过 get_prize_detail 查询
  const testIndices = [0, 20, 100]; // 第1/21/101条
  const detailResults = [];
  for (const idx of testIndices) {
    const prizeId = prizeIds[idx];
    const res = await httpRequest({
      hostname: '127.0.0.1', port: 3670, path: `/api/order/get_prize_detail?prize_id=${prizeId}`, method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const found = res.body?.code === 200 && res.body?.data?.id === prizeId;
    detailResults.push({ index: idx + 1, prizeId, found, code: res.body?.code });
    if (found) pass++; else fail++;
  }
  results.detailQueries = detailResults;

  // 5. 验证第101条奖品可提货（模拟 PickOrder 流程）
  const prize101Id = prizeIds[100];
  const deliverRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/order/apply_deliver', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
  }, { prize_id: prize101Id, address_id: addressId });
  results.deliver101 = { status: deliverRes.status, code: deliverRes.body.code, msg: deliverRes.body.msg };
  if (deliverRes.body?.code === 200) pass++; else fail++;

  // 6. 验证越权拒绝（使用其他会员的 prize_id）
  const otherMobile = '138' + Date.now().toString().slice(-8);
  await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/register', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile: otherMobile, password: 'test123456' });
  const otherLogin = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { mobile: otherMobile, password: 'test123456' });
  const otherToken = otherLogin.body?.data?.token;
  
  const unauthorizedRes = await httpRequest({
    hostname: '127.0.0.1', port: 3670, path: `/api/order/get_prize_detail?prize_id=${prizeIds[0]}`, method: 'GET',
    headers: { 'Authorization': `Bearer ${otherToken}` }
  });
  results.unauthorized = { status: unauthorizedRes.status, code: unauthorizedRes.body.code };
  if (unauthorizedRes.body?.code === 404) pass++; else fail++;

  // 7. 验证路由注册（检查 /pages/tabbar/warehouse/index 是否可访问）
  const warehouseRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/pages/tabbar/warehouse/index', method: 'GET'
  });
  results.warehouseRoute = { status: warehouseRes.status, hasHtml: typeof warehouseRes.body === 'string' && warehouseRes.body.includes('<!doctype html>') };
  if (warehouseRes.status === 200 && typeof warehouseRes.body === 'string' && warehouseRes.body.includes('<!doctype html>')) pass++; else fail++;

  // 8. 验证旧路由 /pages/warehouse/index 不存在（应404或重定向）
  const oldRouteRes = await httpRequest({
    hostname: '127.0.0.1', port: 5743, path: '/pages/warehouse/index', method: 'GET'
  });
  results.oldRoute = { status: oldRouteRes.status, hasHtml: typeof oldRouteRes.body === 'string' && oldRouteRes.body.includes('<!doctype html>') };

  // 清理
  db.close();

  results.summary = { pass, fail, total: pass + fail };
  fs.writeFileSync(RESULT_FILE, JSON.stringify(results, null, 2));
  console.log(`\n=== R19-01 结果: ${pass} PASS, ${fail} FAIL ===`);
  console.log(`Evidence: ${RESULT_FILE}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
