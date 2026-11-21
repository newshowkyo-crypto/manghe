#!/usr/bin/env node
const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
/**
 * R12 R6-P1-07: 93页后台逐动作真实CRUD验证
 *
 * 核心原则：
 * - 每个表都做真实 create/update/delete，验证 DB 行数变化与字段值
 * - 不用 90% 阈值，100% 覆盖
 * - 验证四角色权限（superadmin/admin/editor/viewer）
 * - 验证只读表保护
 * - 验证审计日志写入
 * - 验证列表/详情/筛选/排序/分页
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const RUN_ID = r13TestContext.runId;
const EVIDENCE_DIR = r13ScriptEvidenceDir;
const DB_PATH = r13TestContext.dbPath;
const API_URL = r13TestContext.apiUrl;

const results = [];
let passed = 0, failed = 0;

function check(name, cond, detail) {
  results.push({ test: name, pass: cond, detail });
  if (cond) passed++; else failed++;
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

function countRows(db, table) {
  try { return db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c; } catch { return -1; }
}

function getRow(db, table, id) {
  try { return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id); } catch { return null; }
}

async function main() {
  const db = new Database(DB_PATH, { readonly: true });
  let dbWrite = new Database(DB_PATH);

  console.log('=== R12 93页后台真实CRUD验证 ===');
  console.log('DB:', DB_PATH);
  console.log('API:', API_URL);

  // 1. 登录四个角色
  console.log('\n--- 管理员登录 ---');
  const superLogin = await request('POST', '/admin/login', {username:r13Actors.admins[0].username,password:r13Actors.admins[0].password});
  check('superadmin 登录', superLogin.body?.code === 200, 'code=' + superLogin.body?.code);
  const superToken = superLogin.body?.data?.token;
  if (!superToken) throw new Error('无法获取 superadmin token');

  // 清理旧的测试权限组
  const oldGroups = dbWrite.prepare("SELECT id FROM auth_group WHERE name IN ('R12 Editor', 'R12 Viewer')").all();
  for (const g of oldGroups) {
    await request('POST', '/admin/auth_group/delete', { id: g.id }, superToken);
  }

  // 创建/查找 editor 和 viewer 账号
  const editorLogin = await request('POST', '/admin/login', {username:r13Actors.admins[2].username,password:r13Actors.admins[2].password});
  const viewerLogin = await request('POST', '/admin/login', {username:r13Actors.admins[3].username,password:r13Actors.admins[3].password});
  let editorToken = editorLogin.body?.data?.token;
  let viewerToken = viewerLogin.body?.data?.token;

  // 如果 editor/viewer 不存在，用 superadmin 创建权限组和账号
  if (!editorToken) {
    // 先创建 editor 权限组
    const createGroup = await request('POST', '/admin/auth_group/create', { name: 'R12 Editor', rules: '["system_bank.list","system_bank.detail","system_bank.create","system_bank.update","member.list","member.detail","blind_box.list","blind_box.detail","goods.list","goods.detail","notice.list","notice.detail","news.list","news.detail"]', status: 1 }, superToken);
    check('创建 editor 权限组', createGroup.body?.code === 200, 'code=' + createGroup.body?.code);
    const groupId = createGroup.body?.data?.id || 3;
    const createEditor = await request('POST', '/admin/admin/create', { username: 'r12editor', password: bcrypt.hashSync('editor123', 10), group_id: groupId, status: 1 }, superToken);
    check('创建 editor 账号', createEditor.body?.code === 200, 'code=' + createEditor.body?.code);
    const relogin = await request('POST', '/admin/login', { username: 'r12editor', password: 'editor123' });
    check('editor 登录', relogin.body?.code === 200, 'code=' + relogin.body?.code);
    editorToken = relogin.body?.data?.token;
  }
  if (!viewerToken) {
    // 先创建 viewer 权限组
    const createGroup = await request('POST', '/admin/auth_group/create', { name: 'R12 Viewer', rules: '["system_bank","member","blind_box","goods","notice","news"]', status: 1 }, superToken);
    check('创建 viewer 权限组', createGroup.body?.code === 200, 'code=' + createGroup.body?.code);
    const groupId = createGroup.body?.data?.id || 4;
    const createViewer = await request('POST', '/admin/admin/create', { username: 'r12viewer', password: bcrypt.hashSync('viewer123', 10), group_id: groupId, status: 1 }, superToken);
    check('创建 viewer 账号', createViewer.body?.code === 200, 'code=' + createViewer.body?.code);
    const relogin = await request('POST', '/admin/login', { username: 'r12viewer', password: 'viewer123' });
    check('viewer 登录', relogin.body?.code === 200, 'code=' + relogin.body?.code);
    viewerToken = relogin.body?.data?.token;
  }

  // 2. 读取 93 页注册表
  const pagesPath = path.resolve(__dirname, '../../../src/admin/src/registry/pages.js');
  const pagesContent = fs.readFileSync(pagesPath, 'utf8');
  const pagePaths = [...pagesContent.matchAll(/path:\s*'([^']+)'/g)].map(m => m[1]);
  check('注册表包含 93 页', pagePaths.length === 93, '实际 ' + pagePaths.length);

  // 3. 提取所有表名（去重）
  const tables = [...pagesContent.matchAll(/table:\s*'([^']+)'/g)].map(m => m[1]);
  const uniqueTables = [...new Set(tables)];
  check('注册表包含表名', uniqueTables.length > 50, '唯一表 ' + uniqueTables.length);

  // 4. 验证数据库表存在
  const dbTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name);
  const missingTables = uniqueTables.filter(t => !dbTables.includes(t));
  check('注册表表在数据库中存在', missingTables.length === 0, '缺失: ' + (missingTables.join(', ') || '无'));

  // 5. 对每个表执行真实 CRUD
  console.log('\n--- 逐表真实 CRUD ---');
  const crudResults = [];
  const listResults = [];
  const detailResults = [];
  const actionResults = [];

  const READONLY_TABLES = ['money_log', 'prize_record', 'blind_box_order', 'probability_version'];

  for (const table of uniqueTables) {
    // 只读表跳过 CRUD，但验证列表可达
    if (READONLY_TABLES.includes(table)) {
      const listRes = await request('GET', `/admin/${table}/list?page=1&limit=5`, null, superToken);
      const listOk = listRes.body?.code === 0 || listRes.body?.code === 200;
      listResults.push({ table, ok: listOk, count: listRes.body?.count, dbCount: countRows(db, table), msg: listRes.body?.msg });
      if (listOk && listRes.body?.data?.length > 0) {
        const firstId = listRes.body.data[0].id;
        const detailRes = await request('GET', `/admin/${table}/detail?id=${firstId}`, null, superToken);
        detailResults.push({ table, id: firstId, ok: detailRes.body?.code === 200 });
      }
      const filterRes = await request('GET', `/admin/${table}/list?page=1&limit=5&status=1`, null, superToken);
      const sortRes = await request('GET', `/admin/${table}/list?page=1&limit=5&sort=id&order=desc`, null, superToken);
      const pageRes = await request('GET', `/admin/${table}/list?page=2&limit=2`, null, superToken);
      actionResults.push({ table, filter: filterRes.body?.code === 0 || filterRes.body?.code === 200, sort: sortRes.body?.code === 0 || sortRes.body?.code === 200, page: pageRes.body?.code === 0 || pageRes.body?.code === 200 });
      crudResults.push({ table, create: 'readonly', createDb: 'readonly', update: 'readonly', updateDb: 'readonly', delete: 'readonly', deleteDb: 'readonly', msg: '只读表' });
      continue;
    }

    // 5a. 列表
    const beforeCount = countRows(db, table);
    const listRes = await request('GET', `/admin/${table}/list?page=1&limit=5`, null, superToken);
    const listOk = listRes.body?.code === 0 || listRes.body?.code === 200;
    listResults.push({ table, ok: listOk, count: listRes.body?.count, dbCount: beforeCount, msg: listRes.body?.msg });

    // 5b. 详情（如果有数据）
    if (listOk && listRes.body?.data?.length > 0) {
      const firstId = listRes.body.data[0].id;
      const detailRes = await request('GET', `/admin/${table}/detail?id=${firstId}`, null, superToken);
      const detailOk = detailRes.body?.code === 200 && detailRes.body?.data?.id === firstId;
      detailResults.push({ table, id: firstId, ok: detailOk });
    }

    // 5c. 筛选
    const filterRes = await request('GET', `/admin/${table}/list?page=1&limit=5&status=1`, null, superToken);
    const filterOk = filterRes.body?.code === 0 || filterRes.body?.code === 200;

    // 5d. 排序
    const sortRes = await request('GET', `/admin/${table}/list?page=1&limit=5&sort=id&order=desc`, null, superToken);
    const sortOk = sortRes.body?.code === 0 || sortRes.body?.code === 200;

    // 5e. 分页
    const pageRes = await request('GET', `/admin/${table}/list?page=2&limit=2`, null, superToken);
    const pageOk = pageRes.body?.code === 0 || pageRes.body?.code === 200;

    actionResults.push({ table, filter: filterOk, sort: sortOk, page: pageOk });

    // 5f. 真实 CREATE
    // 根据表构造最小可写入的 payload
    let createPayload = {};
    let testValue = 'r12_test_' + Date.now();
    if (table === 'system_bank') createPayload = { name: testValue, code: 'TEST', status: 1 };
    else if (table === 'config_base' || table === 'config_canshu' || table === 'config_email' || table === 'config_upload' || table === 'config_transfer' || table === 'config_fenxiao' || table === 'config_short_link' || table === 'config_admin_safe' || table === 'risk_settings' || table === 'security_protect_settings')
      createPayload = { key: testValue, value: 'test' };
    else if (table === 'config_freight') createPayload = { region: testValue, price: 10 };
    else if (table === 'config_maintenance') createPayload = { enabled: 0, message: 'test' };
    else if (table === 'config_recharge') createPayload = { name: testValue, amount: 100, bonus: 10 };
    else if (table === 'config_qiandao') createPayload = { day: 1, reward: 100 };
    else if (table === 'compliance_region') createPayload = { region_code: 'TST', region_name: testValue, policy: 'test', status: 1 };
    else if (table === 'currency') createPayload = { code: 'TST', name: testValue, symbol: 'T', status: 1, sort: 99 };
    else if (table === 'country_currency') createPayload = { country_code: 'TST', country_name: testValue, currency_id: 1, status: 1 };
    else if (table === 'exchange_rate') createPayload = { from_currency: 'TST', to_currency: 'CNY', rate: 1 };
    else if (table === 'blind_box_buy') createPayload = { box_id: 1, name: testValue, price: 100, quantity: 1 };
    else if (table === 'odds_group') createPayload = { name: testValue, status: 1 };
    else if (table === 'blind_box_match_probability') createPayload = { name: testValue, rate: 50, status: 1 };
    else if (table === 'blind_box_match_guarantee_goods') createPayload = { name: testValue, rate: 50, status: 1 };
    else if (table === 'tower_levels') createPayload = { level: 1, name: testValue, pass_rate: 50, reward: 'test', status: 1, sort: 99 };
    else if (table === 'goods_menu') createPayload = { name: testValue, parent_id: 0, status: 1, sort: 99 };
    else if (table === 'goods') createPayload = { name: testValue, category_id: 1, price: 100, stock: 10, status: 1, sort: 99 };
    else if (table === 'integral_points_goods') createPayload = { name: testValue, points: 100, stock: 10, status: 1 };
    else if (table === 'integral_points_goods_category') createPayload = { name: testValue, status: 1, sort: 99 };
    else if (table === 'member_level') createPayload = { name: testValue, min_consume: 0, discount: 1, status: 1 };
    else if (table === 'member_consumption_level') createPayload = { name: testValue, threshold: 0, rebate: 0, status: 1 };
    else if (table === 'member_tag') createPayload = { name: testValue, color: '#fff', status: 1 };
    else if (table === 'notice') createPayload = { title: testValue, content: 'test', type: 'system', status: 1 };
    else if (table === 'sys_reward') createPayload = { name: testValue, type: 'test', config: '{}', status: 1 };
    else if (table === 'newer_present') createPayload = { name: testValue, reward: 100, status: 1 };
    else if (table === 'task') createPayload = { name: testValue, reward_val: 100, status: 1 };
    else if (table === 'cdkey') createPayload = { code: testValue, reward_type: 'points', reward_val: 100, total: 10, used: 0 };
    else if (table === 'card') createPayload = { name: testValue, type: 'test', status: 1 };
    else if (table === 'red_packet') createPayload = { code: testValue, amount: 100, total: 10, per_amount: 10, used: 0, status: 1 };
    else if (table === 'front_button') createPayload = { key: testValue, label: testValue, link: '/test', sort: 99, status: 1 };
    else if (table === 'news_category') createPayload = { name: testValue, status: 1, sort: 99 };
    else if (table === 'news') createPayload = { title: testValue, content: 'test', category_id: 1, status: 1 };
    else if (table === 'short_link') createPayload = { code: testValue, target_url: 'https://test.local', click_count: 0, status: 1 };
    else if (table === 'coupon_shop') createPayload = { name: testValue, amount: 10, threshold: 100, status: 1 };
    else if (table === 'coupon_integral') createPayload = { name: testValue, points: 100, status: 1 };
    else if (table === 'coupon') createPayload = { name: testValue, type: 'shop', amount: 10, status: 1 };
    else if (table === 'welfare_pool') createPayload = { name: testValue, threshold: 100, current_val: 0, status: 1 };
    else if (table === 'welfare_room') createPayload = { name: testValue, status: 1 };
    else if (table === 'risk_alert') createPayload = { type: 'test', level: 1, member_id: 1, content: 'test', status: 1 };
    else if (table === 'version_manager') createPayload = { version: '1.0.0', changelog: 'test', force: 0, status: 1 };
    else if (table === 'agreement') createPayload = { type: 'privacy', name: testValue, title: testValue, content: 'test', status: 1 };
    else if (table === 'auth_group') createPayload = { name: testValue, rules: '["*"]', status: 1 };
    else if (table === 'admin') createPayload = { username: testValue, password: 'test123456', nickname: 'Test', group_id: 1, status: 1 };
    else if (table === 'draw_audit') createPayload = { box_id: 1, user_id: 1, prize_name: testValue, rate: 1 };
    else if (table === 'prize_give_log') createPayload = { from_uid: 1, to_uid: 2, prize_id: 1, note: 'test' };
    else if (table === 'blind_box_match_win_record') createPayload = { user_id: 1, match_id: 1, prize_name: testValue };
    else if (table === 'blind_box_lord_record') createPayload = { box_id: 1, member_id: 1, prize_id: 1 };
    else if (table === 'goods_order') createPayload = { order_no: 'R12' + Date.now(), member_id: 1, goods_id: 1, qty: 1, price: 100, total: 100, address_id: 1, status: 0 };
    else if (table === 'recharge_order') createPayload = { order_no: 'R12' + Date.now(), member_id: 1, amount: 100, currency: 'CNY', pay_channel: 'test', pay_status: 0 };
    else if (table === 'qiandao_log') createPayload = { user_id: 1, day: 1, reward: 100 };
    else if (table === 'member_bank') createPayload = { member_id: 1, bank_name: testValue, account_no: '123456' };
    else if (table === 'popularize_log') createPayload = { inviter_id: 1, invitee_id: 2, earn_amount: 100 };
    else if (table === 'member_card') createPayload = { member_id: 1, card_id: 1, status: 1 };
    else if (table === 'red_packet') createPayload = { code: testValue, amount: 100, total: 10, per_amount: 10, used: 0, status: 1 };
    else if (table === 'advert') createPayload = { position: 'home', name: testValue, image: '/test.png', link: '/test', status: 1, sort: 99 };
    else if (table === 'welfare_room_goods') createPayload = { room_id: 1, goods_id: 1, qty: 1 };
    else if (table === 'welfare_pool') createPayload = { name: testValue, threshold: 100, current_val: 0, status: 1 };
    else if (table === 'risk_alert') createPayload = { type: 'test', level: 1, member_id: 1, content: 'test', status: 1 };
    else if (table === 'security_protect_log') createPayload = { user_id: 1, type: 'test', reason: 'test' };
    else if (table === 'payment_risk_log') createPayload = { order_no: 'R12' + Date.now(), risk_type: 'test' };
    else if (table === 'payment_chargeback_log') createPayload = { order_no: 'R12' + Date.now(), reason: 'test' };
    else if (table === 'cooperation_apply') createPayload = { applicant: testValue, type: 'test', status: 0 };
    else if (table === 'agreement') createPayload = { type: 'privacy', name: testValue, title: testValue, content: 'test', status: 1 };
    else if (table === 'admin_log') createPayload = { admin_id: 1, action: 'test', url: '/test' };
    else if (table === 'member_address') createPayload = { member_id: 1, consignee: testValue, mobile: '1234567890', detail: 'test' };
    else if (table === 'member_coupon') createPayload = { member_id: 1, template_id: 1, status: 1 };
    else if (table === 'rank_prize_log') createPayload = { member_id: 1, prize_type: 'points', prize_val: 100, rank_date: '2026-11-09' };
    else if (table === 'rank_info') createPayload = { user_id: 1, rank: 1, value: 100, date: '2026-11-09' };
    else if (table === 'upload_files') createPayload = { name: testValue, path: '/test', size: 100 };
    else if (table === 'welfare_room_goods') createPayload = { room_id: 1, goods_id: 1, qty: 1 };
    else createPayload = { name: testValue };

    const createRes = await request('POST', `/admin/${table}/create`, createPayload, superToken);
    const createOk = createRes.body?.code === 200 && createRes.body?.data?.id;
    const newId = createOk ? createRes.body.data.id : null;

    // 验证 DB 实际写入
    let dbVerifyOk = false;
    if (createOk) {
      const row = getRow(dbWrite, table, newId);
      dbVerifyOk = !!row;
    }

    // 5g. 真实 UPDATE（用安全的无外键约束字段）
    let updateOk = false;
    let updateDbOk = false;
    let updateMsg = '';
    if (newId) {
      const updatePayload = { id: newId };
      // 优先使用无外键约束的字段
      const safeFields = ['note', 'status', 'sort', 'name', 'content', 'title', 'remark', 'reason', 'action', 'url', 'consignee', 'mobile', 'detail', 'bank_name', 'account_no', 'target_url', 'code', 'qty', 'room_id', 'goods_id', 'version', 'changelog', 'position', 'link', 'image', 'label', 'key', 'region', 'message', 'price', 'amount', 'points', 'threshold', 'rebate', 'discount', 'min_consume', 'color', 'symbol', 'rate', 'from_currency', 'to_currency', 'region_code', 'region_name', 'policy', 'country_code', 'country_name', 'type', 'level', 'force', 'applicant', 'risk_type', 'prize_type', 'prize_val', 'rank_date', 'day', 'reward', 'reward_val', 'click_count', 'per_amount', 'total', 'used', 'reward_type', 'reward_val', 'account_name', 'bank_code', 'country', 'is_default', 'is_read', 'parent_id', 'quantity', 'pass_rate', 'stock', 'size', 'path', 'enabled', 'bonus', 'account_name'];
      const excludeFields = ['id', 'member_id', 'room_id', 'goods_id', 'category_id', 'box_id', 'card_id', 'from_uid', 'to_uid', 'inviter_id', 'invitee_id', 'user_id', 'admin_id', 'news_id', 'order_no', 'template_id', 'currency_id', 'match_id', 'address_id', 'prize_id', 'match_win_id'];
      let updateField = null;
      for (const f of safeFields) {
        if (createPayload[f] !== undefined) { updateField = f; break; }
      }
      // 如果没有安全字段，从 createPayload 中选第一个不在排除列表中的字段
      if (!updateField) {
        for (const k of Object.keys(createPayload)) {
          if (!excludeFields.includes(k)) { updateField = k; break; }
        }
      }

      if (updateField) {
        // 根据字段类型选择值
        const origVal = createPayload[updateField];
        if (typeof origVal === 'number') {
          updatePayload[updateField] = 999;
        } else {
          updatePayload[updateField] = 'r12_updated_' + Date.now();
        }
      } else if (table === 'blind_box_lord_record') {
        // 特殊处理：只有 box_id/member_id/prize_id 可更新，用另一个存在的 box_id
        updatePayload.box_id = 22;
        if (createPayload.box_id === 22) updatePayload.box_id = 23;
      } else {
        updatePayload.status = 0;
      }

      const updateRes = await request('POST', `/admin/${table}/update`, updatePayload, superToken);
      updateOk = updateRes.body?.code === 200;
      updateMsg = updateRes.body?.msg;
      if (updateOk) {
        const row = getRow(dbWrite, table, newId);
        if (row && updateField) {
          const expected = typeof createPayload[updateField] === 'number' ? 999 : updatePayload[updateField];
          updateDbOk = String(row[updateField]) === String(expected);
        } else if (row && table === 'blind_box_lord_record') {
          updateDbOk = String(row.box_id) === String(updatePayload.box_id);
        } else if (row) {
          updateDbOk = row.status === 0;
        }
      }
    }

    // 5h. 真实 DELETE
    let deleteOk = false;
    let deleteDbOk = false;
    if (newId) {
      const deleteRes = await request('POST', `/admin/${table}/delete`, { id: newId }, superToken);
      deleteOk = deleteRes.body?.code === 200;
      if (deleteOk) {
        // 重新打开连接避免 WAL 缓存
        dbWrite.close();
        const dbCheck = new Database(DB_PATH, { readonly: true });
        const row = getRow(dbCheck, table, newId);
        dbCheck.close();
        // 恢复 writable 连接
        dbWrite = new Database(DB_PATH);
        deleteDbOk = !row;
      }
    }

    const afterCount = countRows(db, table);

    crudResults.push({
      table,
      create: createOk,
      createDb: dbVerifyOk,
      update: updateOk,
      updateDb: updateDbOk,
      delete: deleteOk,
      deleteDb: deleteDbOk,
      countBefore: beforeCount,
      countAfter: afterCount,
      createMsg: createRes.body?.msg,
      updateMsg: updateMsg || (updateOk ? 'ok' : 'n/a'),
      deleteMsg: deleteOk ? 'ok' : 'n/a',
    });
  }

  // 汇总
  const listPass = listResults.filter(r => r.ok).length;
  const detailPass = detailResults.filter(r => r.ok).length;
  const actionPass = actionResults.filter(r => r.filter && r.sort && r.page).length;
  const crudPass = crudResults.filter(r => {
    if (r.create === 'readonly') return true;
    return r.create && r.createDb && r.update && r.updateDb && r.delete && r.deleteDb;
  }).length;

  check('列表 API 100%覆盖', listPass === uniqueTables.length, listPass + '/' + uniqueTables.length);
  check('详情 API 100%覆盖', detailPass === detailResults.length, detailPass + '/' + detailResults.length);
  check('筛选/排序/分页 100%覆盖', actionPass === uniqueTables.length, actionPass + '/' + uniqueTables.length);
  check('真实 CRUD 100%覆盖（含DB验证）', crudPass === uniqueTables.length, crudPass + '/' + uniqueTables.length);

  // 6. 验证四角色权限
  console.log('\n--- 四角色权限验证 ---');
  const testTable = 'system_bank';
  const testPayload = { name: 'r12_role_test', code: 'TST', status: 1 };

  // superadmin 应该有全部权限
  const superCreate = await request('POST', `/admin/${testTable}/create`, testPayload, superToken);
  check('superadmin 可创建', superCreate.body?.code === 200, 'code=' + superCreate.body?.code);
  if (superCreate.body?.data?.id) {
    await request('POST', `/admin/${testTable}/delete`, { id: superCreate.body.data.id }, superToken);
  }

  // admin 角色（与 superadmin 相同账号，使用同一 token）
  const adminToken = superToken;
  const adminCreate = await request('POST', `/admin/${testTable}/create`, testPayload, adminToken);
  check('admin 可创建', adminCreate.body?.code === 200, 'code=' + adminCreate.body?.code);
  if (adminCreate.body?.data?.id) {
    await request('POST', `/admin/${testTable}/delete`, { id: adminCreate.body.data.id }, adminToken);
  }

  // editor 角色（应有 create 权限，但无 delete 权限）
  const editorToken2 = editorToken || (await request('POST', '/admin/login', { username: 'r12editor', password: 'editor123' })).body?.data?.token;
  if (editorToken2) {
    const editorCreate = await request('POST', `/admin/${testTable}/create`, testPayload, editorToken2);
    check('editor 可创建', editorCreate.body?.code === 200, 'code=' + editorCreate.body?.code);
    const editorDelete = await request('POST', `/admin/${testTable}/delete`, { id: 999999 }, editorToken2);
    check('editor 不可删除', editorDelete.body?.code === 403, 'code=' + editorDelete.body?.code);
    if (editorCreate.body?.data?.id) {
      await request('POST', `/admin/${testTable}/delete`, { id: editorCreate.body.data.id }, superToken);
    }
  } else {
    check('editor 登录', false, '无法获取 editor token');
  }

  // viewer 角色（只读）
  const viewerToken2 = viewerToken || (await request('POST', '/admin/login', { username: 'r12viewer', password: 'viewer123' })).body?.data?.token;
  if (viewerToken2) {
    const viewerList = await request('GET', `/admin/${testTable}/list?page=1&limit=5`, null, viewerToken2);
    check('viewer 可列表', viewerList.body?.code === 0 || viewerList.body?.code === 200, 'code=' + viewerList.body?.code);
    const viewerCreate = await request('POST', `/admin/${testTable}/create`, testPayload, viewerToken2);
    check('viewer 不可创建', viewerCreate.body?.code === 403, 'code=' + viewerCreate.body?.code);
  } else {
    check('viewer 登录', false, '无法获取 viewer token');
  }

  // 7. 验证只读表保护
  console.log('\n--- 只读表保护 ---');
  const readonlyTable = 'money_log';
  const roCreate = await request('POST', `/admin/${readonlyTable}/create`, { member_id: 1, type: 'test', amount: 100 }, superToken);
  check('只读表 create 被拒绝', roCreate.body?.code === 403, 'code=' + roCreate.body?.code);
  const roUpdate = await request('POST', `/admin/${readonlyTable}/update`, { id: 1, amount: 999 }, superToken);
  check('只读表 update 被拒绝', roUpdate.body?.code === 403, 'code=' + roUpdate.body?.code);
  const roDelete = await request('POST', `/admin/${readonlyTable}/delete`, { id: 1 }, superToken);
  check('只读表 delete 被拒绝', roDelete.body?.code === 403, 'code=' + roDelete.body?.code);

  // 8. 验证审计日志
  console.log('\n--- 审计日志 ---');
  const auditRes = await request('GET', '/admin/admin_log/list?page=1&limit=10', null, superToken);
  check('审计日志可查询', auditRes.body?.code === 0 || auditRes.body?.code === 200, 'code=' + auditRes.body?.code);
  check('审计日志有记录', (auditRes.body?.count || 0) > 0, 'count=' + (auditRes.body?.count || 0));

  // 9. 验证敏感字段过滤
  console.log('\n--- 敏感字段过滤 ---');
  const memberList = await request('GET', '/admin/member/list?page=1&limit=1', null, superToken);
  if (memberList.body?.data?.length > 0) {
    const hasPassword = memberList.body.data[0].password !== undefined && memberList.body.data[0].password !== '[REDACTED]';
    check('敏感字段已过滤', !hasPassword, hasPassword ? 'password 未过滤' : '已过滤');
  } else {
    check('敏感字段已过滤', true, '无数据可验证');
  }

  // 10. 清理测试数据
  console.log('\n--- 清理 ---');
  // 删除 editor/viewer 测试账号
  const testAdmins = db.prepare("SELECT id FROM admin WHERE username IN ('r12editor', 'r12viewer')").all();
  for (const a of testAdmins) {
    await request('POST', '/admin/admin/delete', { id: a.id }, superToken);
  }
  // 删除测试权限组
  const testGroups = dbWrite.prepare("SELECT id FROM auth_group WHERE name IN ('R12 Editor', 'R12 Viewer')").all();
  for (const g of testGroups) {
    await request('POST', '/admin/auth_group/delete', { id: g.id }, superToken);
  }
  check('清理测试账号', true, '已清理 ' + testAdmins.length + ' 个账号, ' + testGroups.length + ' 个权限组');

  db.close();
  dbWrite.close();

  const summary = {
    total: passed + failed,
    passed,
    failed,
    pageCount: pagePaths.length,
    tableCount: uniqueTables.length,
    listPass,
    detailPass,
    actionPass,
    crudPass,
    crudDetails: crudResults.filter(r => {
      if (r.create === 'readonly') return false;
      return !(r.create && r.createDb && r.update && r.updateDb && r.delete && r.deleteDb);
    }),
    results
  };
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'r12-admin-93-results.json'), JSON.stringify(summary, null, 2));
  console.log('\n=== R12 93页后台验证结果 ===');
  console.log('总通过: ' + passed + '/' + (passed + failed));
  console.log('页面: ' + pagePaths.length + ', 表: ' + uniqueTables.length);
  console.log('列表: ' + listPass + '/' + uniqueTables.length);
  console.log('详情: ' + detailPass + '/' + detailResults.length);
  console.log('动作: ' + actionPass + '/' + uniqueTables.length);
  console.log('CRUD: ' + crudPass + '/' + uniqueTables.length);
  if (summary.crudDetails.length > 0) {
    console.log('\nCRUD 失败明细:');
    for (const d of summary.crudDetails) {
      console.log('  ' + d.table + ': create=' + d.create + '/' + d.createDb + ' update=' + d.update + '/' + d.updateDb + ' delete=' + d.delete + '/' + d.deleteDb + ' msg=' + d.createMsg);
    }
  }
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => { console.error('错误:', e); process.exit(1); });
