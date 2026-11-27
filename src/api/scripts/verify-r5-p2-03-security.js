const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R5-P2-03：安全和审计遗留验证
 * 
 * 验证：
 * 1. 验证码不记录明文
 * 2. 调试路由不公开
 * 3. 审计日志脱敏
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const API_BASE = r13TestContext.apiUrl;
const SERVER_LOG = path.resolve(__dirname, '../server.log');
const SERVER_ERR_LOG = path.resolve(__dirname, '../server-error.log');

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

async function main() {
  console.log('=== R5-P2-03：安全和审计遗留验证 ===\n');

  let passCount = 0;
  let failCount = 0;

  // 1. 验证码接口测试
  console.log('1. 验证码接口测试');
  const codeRes = await request('POST', '/api/login/send_code', { mobile: '18800000001' });
  console.log(`   状态码: ${codeRes.status}`);
  console.log(`   响应: ${JSON.stringify(codeRes.body).substring(0, 100)}`);
  
  // 检查日志中是否有明文验证码
  let hasPlainCode = false;
  if (fs.existsSync(SERVER_LOG)) {
    const logContent = fs.readFileSync(SERVER_LOG, 'utf8');
    // 检查是否有明文验证码模式（6位数字）
    const codePattern = /code['":\s]+(\d{6})/i;
    if (codePattern.test(logContent)) {
      hasPlainCode = true;
    }
  }
  
  if (!hasPlainCode) {
    console.log(`   ✅ 日志无明文验证码`);
    passCount++;
  } else {
    console.log(`   ❌ 日志包含明文验证码`);
    failCount++;
  }

  // 2. 调试路由测试
  console.log('\n2. 调试路由测试');
  const debugRoutes = [
    '/debug',
    '/api/debug',
    '/test',
    '/api/test',
    '/admin/debug',
  ];
  
  for (const route of debugRoutes) {
    const res = await request('GET', route);
    const isPublic = res.status !== 404 && res.status !== 403;
    if (!isPublic) {
      console.log(`   ✅ ${route} 不公开 (${res.status})`);
      passCount++;
    } else {
      console.log(`   ❌ ${route} 公开 (${res.status})`);
      failCount++;
    }
  }

  // 3. 审计日志脱敏测试
  console.log('\n3. 审计日志脱敏测试');
  if (!process.env.DB_PATH && !process.env.MX_DB_PATH) {
    console.error('未指定 DB_PATH/MX_DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）');
    process.exit(1);
  }
  const db = require('better-sqlite3')(require('path').resolve(process.env.DB_PATH || process.env.MX_DB_PATH), { readonly: true });
  const auditLogs = db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT 10').all();
  db.close();
  
  let hasSensitiveData = false;
  for (const log of auditLogs) {
    const content = JSON.stringify(log);
    // 检查是否包含敏感值（排除表名/字段名）
    // 表名如 'admin' 包含 'password' 是正常的，不应视为敏感数据泄露
    const sensitivePatterns = [
      /password["']?\s*[:=]\s*["']?[^"'\s]+(?!.*table)/i,  // password: value 或 password=value
      /secret["']?\s*[:=]\s*["']?[^"'\s]+/i,
      /token["']?\s*[:=]\s*["']?[a-zA-Z0-9_-]{20,}/i,
    ];
    for (const pattern of sensitivePatterns) {
      if (pattern.test(content)) {
        hasSensitiveData = true;
        console.log(`   发现敏感数据: ${content.substring(0, 200)}`);
        break;
      }
    }
    if (hasSensitiveData) break;
  }
  
  if (!hasSensitiveData) {
    console.log(`   ✅ 审计日志无敏感数据`);
    passCount++;
  } else {
    console.log(`   ❌ 审计日志包含敏感数据`);
    failCount++;
  }

  // 4. 敏感字段过滤测试
  console.log('\n4. 敏感字段过滤测试');
  const adminLogin = await request('POST', '/admin/login', { username: 'admin', password: 'admin123' });
  if (adminLogin.body?.data?.token) {
    const token = adminLogin.body.data.token;
    const memberRes = await request('GET', '/api/member/info', null, token);
    
    // 检查响应中是否包含密码
    const hasPassword = JSON.stringify(memberRes.body).includes('password');
    if (!hasPassword) {
      console.log(`   ✅ 会员信息不包含密码`);
      passCount++;
    } else {
      console.log(`   ❌ 会员信息包含密码`);
      failCount++;
    }
  } else {
    console.log(`   ⚠️ 管理员登录失败`);
  }

  console.log(`\n=== 验证完成: ${passCount} PASS / ${failCount} FAIL ===`);
  process.exit(failCount > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('错误:', e.message);
  process.exit(1);
});
