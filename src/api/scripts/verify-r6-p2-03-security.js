const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * R6-P2-03 生产调试限制、会话失效、日志脱敏、上传和资源权限验证
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { getApiUrl, getDbPath, assertNotMainDb, verifyDbIdentity } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;
const DB_PATH = r13TestContext.dbPath;
assertNotMainDb(DB_PATH);

// R7: 验证库身份
const RUN_ID = r13TestContext.runId;
const identity = verifyDbIdentity(DB_PATH, RUN_ID);
console.log(`[R7] 库身份: ${identity.path} (${identity.size} bytes)`);
if (identity.runId) console.log(`[R7] run-id: ${identity.runId}`);

function request(method, path, body = null, token = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json', ...headers },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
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

async function login(mobile, password) {
  const res = await request('POST', '/api/login/account_login', { account: mobile, password });
  return res.body?.data?.token;
}

async function main() {
  console.log('=== R6-P2-03 安全验证 ===\n');
  
  // 测试1: 生产调试限制（非生产环境应可访问）
  console.log('--- 测试1: 调试路由访问控制 ---');
  const debugRes = await request('GET', '/debug/routes');
  console.log(`GET /debug/routes: status=${debugRes.status}, code=${debugRes.body?.code || 'N/A'}`);
  if (debugRes.status === 200 || debugRes.status === 404) {
    console.log('✅ 调试路由访问控制正常（非生产环境可访问或返回404）');
  } else {
    console.log(`❌ 调试路由访问异常: ${debugRes.status}`);
  }
  
  const debugAddrRes = await request('GET', '/debug/address-list');
  console.log(`GET /debug/address-list: status=${debugAddrRes.status}, code=${debugAddrRes.body?.code || 'N/A'}`);
  if (debugAddrRes.status === 401 || debugAddrRes.status === 404) {
    console.log('✅ 调试地址路由需要鉴权或返回404');
  } else {
    console.log(`❌ 调试地址路由访问异常: ${debugAddrRes.status}`);
  }
  
  // 测试2: 会话失效（使用无效 Token）
  console.log('\n--- 测试2: 会话失效验证 ---');
  const invalidToken = 'invalid.token.here';
  const invalidRes = await request('GET', '/api/member/balance', null, invalidToken);
  console.log(`无效 Token 访问: status=${invalidRes.status}, code=${invalidRes.body?.code}, msg=${invalidRes.body?.msg}`);
  if (invalidRes.body?.code === 401) {
    console.log('✅ 无效 Token 被拒绝');
  } else {
    console.log('❌ 无效 Token 未被拒绝');
  }
  
  // 测试3: 日志脱敏（检查错误响应）
  console.log('\n--- 测试3: 日志脱敏验证 ---');
  // 触发一个错误，检查响应中是否包含敏感信息
  const errorRes = await request('GET', '/api/nonexistent');
  console.log(`不存在路由: status=${errorRes.status}, body=${JSON.stringify(errorRes.body)}`);
  if (errorRes.status === 404 && !JSON.stringify(errorRes.body).includes('password') && !JSON.stringify(errorRes.body).includes('secret')) {
    console.log('✅ 错误响应已脱敏');
  } else {
    console.log('❌ 错误响应可能包含敏感信息');
  }
  
  // 测试4: 上传功能验证
  console.log('\n--- 测试4: 上传功能验证 ---');
  
  // 登录获取 Token
  const token = await login('18800000001', 'test123456');
  if (!token) {
    console.log('❌ 登录失败，跳过上传测试');
  } else {
    console.log('✅ 登录成功');
    
    // 测试上传图片（使用一个简单的 PNG 文件）
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG signature
      0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52, // IHDR chunk
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, // 1x1 pixel
      0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
      0xDE, 0x00, 0x00, 0x00, 0x0C, 0x49, 0x44, 0x41,
      0x54, 0x08, 0xD7, 0x63, 0xF8, 0xCF, 0xC0, 0x00,
      0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xDD, 0x8D,
      0xB0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E,
      0x44, 0xAE, 0x42, 0x60, 0x82
    ]);
    
    // 创建 multipart/form-data 请求
    const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
    const formData = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.png"\r\nContent-Type: image/png\r\n\r\n`),
      pngBuffer,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);
    
    const uploadRes = await new Promise((resolve, reject) => {
      const url = new URL('/api/upload/image', API_BASE);
      const req = http.request({
        method: 'POST',
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': formData.length,
          'Authorization': `Bearer ${token}`,
        },
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
          catch (e) { resolve({ status: res.statusCode, body: data }); }
        });
      });
      req.on('error', reject);
      req.write(formData);
      req.end();
    });
    
    console.log(`上传图片: status=${uploadRes.status}, code=${uploadRes.body?.code}, msg=${uploadRes.body?.msg}`);
    if (uploadRes.body?.code === 200) {
      console.log('✅ 图片上传成功');
      console.log(`  文件: ${uploadRes.body.data?.filename}`);
      console.log(`  URL: ${uploadRes.body.data?.url}`);
    } else {
      console.log(`❌ 图片上传失败: ${JSON.stringify(uploadRes.body)}`);
    }
    
    // 测试上传无效文件类型
    const txtBuffer = Buffer.from('Hello, this is a text file.');
    const formData2 = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.txt"\r\nContent-Type: text/plain\r\n\r\n`),
      txtBuffer,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);
    
    const uploadRes2 = await new Promise((resolve, reject) => {
      const url = new URL('/api/upload/image', API_BASE);
      const req = http.request({
        method: 'POST',
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': formData2.length,
          'Authorization': `Bearer ${token}`,
        },
      }, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
          catch (e) { resolve({ status: res.statusCode, body: data }); }
        });
      });
      req.on('error', reject);
      req.write(formData2);
      req.end();
    });
    
    console.log(`上传无效文件: status=${uploadRes2.status}, code=${uploadRes2.body?.code}, msg=${uploadRes2.body?.msg}`);
    if (uploadRes2.body?.code === 400 || uploadRes2.body?.code === 500) {
      console.log('✅ 无效文件类型被拒绝');
    } else {
      console.log(`❌ 无效文件类型未被拒绝: ${JSON.stringify(uploadRes2.body)}`);
    }
  }
  
  // 测试5: 资源访问控制
  console.log('\n--- 测试5: 资源访问控制 ---');
  const assetRes = await request('GET', '/assets/');
  console.log(`GET /assets/: status=${assetRes.status}`);
  if (assetRes.status === 200 || assetRes.status === 403 || assetRes.status === 404) {
    console.log('✅ 资源访问控制正常');
  } else {
    console.log(`❌ 资源访问异常: ${assetRes.status}`);
  }
  
  console.log('\n=== 验证完成 ===');
}

main().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
