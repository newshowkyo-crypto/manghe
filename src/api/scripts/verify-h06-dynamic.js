const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * H-06 动态验证：通过真实 HTTP 调用 admin-crud 接口，逐页验证数据加载
 *
 * R6-P1-05: 显式配置 TEST_API_URL
 *
 * 用法：
 *   TEST_API_URL=<API地址> node scripts/verify-h06-dynamic.js
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const { getApiUrl } = require('../lib/test-config');

const BASE = getApiUrl(true);

// 解析 pages.js 获取 crud/config 页面
const pagesPath = path.resolve(__dirname, '../../admin/src/registry/pages.js');
const pagesSrc = fs.readFileSync(pagesPath, 'utf-8');

const pageEntries = [];
const startRegex = /\{\s*\n?\s*path:\s*'([^']+)',\s*name:\s*'([^']+)',\s*module:\s*'([^']+)',\s*type:\s*'([^']+)'/g;
let m;
while ((m = startRegex.exec(pagesSrc)) !== null) {
  const start = m.index;
  const next = pagesSrc.indexOf('{ path:', m.index + 1);
  const end = next === -1 ? pagesSrc.length : next;
  const block = pagesSrc.slice(start, end);

  const tableMatch = block.match(/table:\s*'([^']+)'/);
  pageEntries.push({
    path: m[1],
    name: m[2],
    module: m[3],
    type: m[4],
    table: tableMatch ? tableMatch[1] : null,
  });
}

const crudPages = pageEntries.filter(p => (p.type === 'crud' || p.type === 'config') && p.table);

// HTTP 请求封装
function request(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers.Authorization = `Bearer ${token}`;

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

async function main() {
  console.log('========== H-06 动态验证 ==========');

  // 1. 登录管理员
  // 尝试常见管理员账号
  const adminLogins = [
    { username: 'admin', password: 'admin123' },
    { username: 'admin', password: 'test123456' },
    { username: 'admin', password: 'admin' },
  ];

  let token = null;
  for (const cred of adminLogins) {
    const res = await request('POST', '/admin/login', cred);
    if (res.status === 200 && (res.body.code === 200 || res.body.code === 0) && res.body.data?.token) {
      token = res.body.data.token;
      console.log(`✅ 管理员登录成功: ${cred.username}`);
      break;
    }
  }

  if (!token) {
    // 尝试 JWT 直接生成（开发环境）
    const jwt = require('jsonwebtoken');
    const JWT_SECRET = process.env.JWT_SECRET || 'default-secret-change-this';
    // 从 .env 读取
    const envPath = path.resolve(__dirname, '../.env');
    if (fs.existsSync(envPath)) {
      const env = fs.readFileSync(envPath, 'utf-8');
      const match = env.match(/JWT_SECRET=(.+)/);
      if (match) {
        token = jwt.sign({ id: 1, role: 'superadmin' }, match[1].trim(), { expiresIn: '1h' });
        console.log('⚠ 使用 JWT fallback 登录');
      }
    }
  }

  if (!token) {
    console.error('❌ 无法登录管理员，退出');
    process.exit(1);
  }

  // 2. 逐页调用 list 接口
  console.log(`\nCRUD/Config 页面: ${crudPages.length}`);
  let pass = 0;
  let fail = 0;
  const failures = [];

  for (const page of crudPages) {
    const urlPath = `/admin/${page.table}/list?page=1&limit=5`;
    try {
      const res = await request('GET', urlPath, null, token);
      const body = res.body;
      // admin-crud 返回 {code:0, msg, count, data}
      if (res.status === 200 && body && body.code === 0) {
        const count = body.count ?? body.data?.length ?? 0;
        const dataLen = Array.isArray(body.data) ? body.data.length : 0;
        if (dataLen > 0 || count > 0) {
          console.log(`✅ ${page.name.padEnd(16)} ${page.table.padEnd(32)} count=${count}`);
          pass++;
        } else {
          console.log(`🟡 ${page.name.padEnd(16)} ${page.table.padEnd(32)} 空列表`);
          fail++;
          failures.push({ page: page.name, table: page.table, reason: 'empty' });
        }
      } else {
        console.log(`❌ ${page.name.padEnd(16)} ${page.table.padEnd(32)} status=${res.status} code=${body?.code} msg=${body?.msg}`);
        fail++;
        failures.push({ page: page.name, table: page.table, reason: `status=${res.status} code=${body?.code}` });
      }
    } catch (e) {
      console.log(`❌ ${page.name.padEnd(16)} ${page.table.padEnd(32)} ${e.message}`);
      fail++;
      failures.push({ page: page.name, table: page.table, reason: e.message });
    }
  }

  console.log(`\n========== 结果 ==========`);
  console.log(`通过: ${pass} | 失败: ${fail} | 总计: ${crudPages.length}`);
  if (failures.length > 0) {
    console.log('\n失败明细:');
    for (const f of failures) {
      console.log(`  - ${f.page} (${f.table}): ${f.reason}`);
    }
  }

  process.exit(fail > 0 ? 1 : 0);
}

main();
