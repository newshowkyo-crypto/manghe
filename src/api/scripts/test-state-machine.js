const r13TestContext = require('../lib/test-config').getWriteContext({api:true});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const r13Actors = require('../lib/fixture-actors').createActors();
const http = require('http');
const { getApiUrl } = require('../lib/test-config');

const API_BASE = r13TestContext.apiUrl;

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
  // 登录测试用户
  const loginRes = await request('POST', '/api/login/account_login', {account:r13Actors.primary.account,password:r13Actors.primary.password});
  console.log('Login:', JSON.stringify(loginRes.body, null, 2));
  const token = loginRes.body?.data?.token;
  
  if (!token) {
    console.log('Login failed');
    return;
  }

  // 测试 apply_deliver（使用已收货奖品 3113）
  const res = await request('POST', '/api/order/apply_deliver', { prize_id: 3113, address_id: 1 }, token);
  console.log('apply_deliver:', JSON.stringify(res.body, null, 2));

  // 测试 confirm_deliver（使用未发货奖品 3113）
  const res2 = await request('POST', '/api/order/confirm_deliver', { prize_id: 3113 }, token);
  console.log('confirm_deliver:', JSON.stringify(res2.body, null, 2));

  // 测试 prize_give（使用已收货奖品 3113）
  const res3 = await request('POST', '/api/order/prize_give', { prize_id: 3113, to_uid: 4, note: 'test' }, token);
  console.log('prize_give:', JSON.stringify(res3.body, null, 2));
}

main();
