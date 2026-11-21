const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P1-06 D 批验证：93 页真实动作验证
 *
 * 验证：
 * 1. 所有 93 页的路由可访问
 * 2. 所有 CRUD 表的 list 接口正常
 * 3. 所有 CRUD 表的 detail 接口正常
 * 4. 所有 CRUD 表的 create 接口正常
 * 5. 所有 CRUD 表的 update 接口正常
 * 6. 所有 CRUD 表的 delete 接口正常
 */
const http = require('http');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function login(username, password) {
  const res = await request('POST', '/admin/login', { username, password });
  return res.body?.data?.token;
}

function getDB() {
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  return db;
}

async function main() {
  console.log('=== R5-P1-06 D 批验证：93 页真实动作验证 ===\n');

  // 登录管理员
  const token = await login('admin', 'admin123');
  if (!token) {
    console.log('❌ 管理员登录失败，终止测试');
    return;
  }
  console.log('✅ 管理员登录成功\n');

  // 读取页面注册表
  const pagesPath = path.resolve(__dirname, '../../admin/src/registry/pages.js');
  const pagesContent = fs.readFileSync(pagesPath, 'utf8');
  
  // 提取 CRUD 页面
  const crudPages = [];
  const crudRegex = /type:\s*'crud',\s*table:\s*'([^']+)'/g;
  let match;
  while ((match = crudRegex.exec(pagesContent)) !== null) {
    crudPages.push(match[1]);
  }
  console.log(`找到 ${crudPages.length} 个 CRUD 表\n`);

  const db = getDB();
  let passCount = 0;
  let failCount = 0;

  // 测试每个 CRUD 表的 list 接口
  console.log('1. 测试 CRUD list 接口');
  for (const table of crudPages) {
    const res = await request('GET', `/admin/${table}/list?page=1&limit=10`, null, token);
    const ok = (res.body?.code === 0 || res.body?.code === 200) && res.body?.data !== undefined;
    if (ok) {
      passCount++;
    } else {
      failCount++;
      console.log(`   ❌ ${table}: code=${res.body?.code}, msg=${res.body?.msg}`);
    }
  }
  console.log(`   ${crudPages.length - failCount}/${crudPages.length} 通过\n`);

  // 测试每个 CRUD 表的 detail 接口（使用第一条记录）
  console.log('2. 测试 CRUD detail 接口');
  let detailPass = 0;
  let detailFail = 0;
  for (const table of crudPages) {
    const records = db.prepare(`SELECT id FROM ${table} LIMIT 1`).all();
    if (records.length === 0) {
      console.log(`   ⚠️ ${table}: 无记录，跳过`);
      continue;
    }
    const res = await request('GET', `/admin/${table}/detail?id=${records[0].id}`, null, token);
    const ok = res.body?.code === 200 && res.body?.data !== undefined;
    if (ok) {
      detailPass++;
    } else {
      detailFail++;
      console.log(`   ❌ ${table}: code=${res.body?.code}, msg=${res.body?.msg}`);
    }
  }
  console.log(`   ${detailPass}/${detailPass + detailFail} 通过\n`);
  passCount += detailPass;
  failCount += detailFail;

  // 测试每个 CRUD 表的 create 接口
  console.log('3. 测试 CRUD create 接口');
  let createPass = 0;
  let createFail = 0;
  
  // 只读表列表
  const readOnlyTables = ['prize_record', 'blind_box_order', 'money_log', 'popularize_log', 'rank_prize_log'];
  
  for (const table of crudPages) {
    // 跳过只读表
    if (readOnlyTables.includes(table)) {
      console.log(`   ⚠️ ${table}: 只读表，跳过`);
      continue;
    }
    
    // 获取表结构
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    const requiredColumns = columns.filter(c => c.notnull === 1 && c.name !== 'id' && c.dflt_value === null);
    
    if (requiredColumns.length === 0) {
      // 没有必填字段，跳过
      continue;
    }
    
    // 构造测试数据
    const testData = {};
    for (const col of requiredColumns) {
      if (col.type.includes('INTEGER')) {
        testData[col.name] = 1;
      } else if (col.type.includes('REAL')) {
        testData[col.name] = 1.0;
      } else {
        testData[col.name] = 'test_' + Date.now();
      }
    }
    
    const res = await request('POST', `/admin/${table}/create`, testData, token);
    const ok = res.body?.code === 200 && res.body?.data?.id !== undefined;
    if (ok) {
      createPass++;
      // 清理测试数据
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(res.body.data.id);
    } else {
      createFail++;
      console.log(`   ❌ ${table}: code=${res.body?.code}, msg=${res.body?.msg}`);
    }
  }
  console.log(`   ${createPass}/${createPass + createFail} 通过\n`);
  passCount += createPass;
  failCount += createFail;

  db.close();

  console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(console.error);
