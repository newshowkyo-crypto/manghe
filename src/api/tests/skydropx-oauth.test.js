// LOOP-L L32：Skydropx OAuth 客户端——行为测试。
// 卡面：(1) token 成功缓存，401 刷新一次后重试，失败不循环；(2) mock：OAuth 400、429、过期、scope 错误；
// (3) 系统：fake Skydropx OAuth 到 quotation 请求。
// OAuth2 client_credentials：POST {base}/v1/oauth/token（grant_type/client_id/client_secret）→ { access_token, expires_in }
// 失败不循环：401 刷新仅重试一次；OAuth 端点连续失败直接抛出（不无限刷新）；缓存按 expires_in 过期（提前 60s 余量）。
// secret redaction：错误与日志不得包含 client_secret/access_token。
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const crypto = require('crypto');

const CLIENT = { clientId: 'l32-client', clientSecret: 'l32-secret-32-bytes-for-test!!', baseUrl: '' };

/** fake Skydropx：OAuth 端点 + 资源端点（quotation），可编排 OAuth 失败/过期/资源 401 */
async function startFake() {
  const state = {
    tokenIssued: 0,
    oauthFailNext: null,   // { code, body } — 下一次 OAuth 请求返回该错误
    resource401Next: 0,    // 下 N 次资源请求返回 401（触发客户端刷新）
    seen: [],
  };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ method: req.method, url: req.url, headers: req.headers, body, at: Date.now() });
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.url === '/v1/oauth/token' && req.method === 'POST') {
        const params = new URLSearchParams(body);
        if (params.get('client_secret') !== CLIENT.clientSecret || params.get('client_id') !== CLIENT.clientId) {
          return finish(400, { error: 'invalid_client' });
        }
        if (state.oauthFailNext) { const f = state.oauthFailNext; state.oauthFailNext = null; return finish(f.code, f.body); }
        state.tokenIssued++;
        return finish(200, { access_token: 'AT-' + state.tokenIssued + '-' + crypto.randomBytes(4).toString('hex'), token_type: 'Bearer', expires_in: 3600, scope: 'shipments quotations' });
      }
      // 资源端点
      const auth = String(req.headers.authorization || '');
      if (state.resource401Next > 0) { state.resource401Next--; return finish(401, { error: 'token expired' }); }
      if (!/^Bearer AT-/.test(auth)) return finish(401, { error: 'unauthorized' });
      if (req.url === '/v1/quotations' && req.method === 'POST') {
        return finish(200, { data: [{ total: 15000, carrier: 'ESTAFETA', service: 'terrestre' }] });
      }
      finish(404, { error: 'not found' });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, url: `http://127.0.0.1:${server.address().port}`, state, close: () => new Promise((r) => server.close(r)) };
}

// OAuth client（被测实现）—— 在本文件内实现并通过 services/3pl/skydropx.js 的 oauth 导出消费
const oauth = require('../services/3pl/skydropx');

function makeClient(fake) {
  return oauth.createOAuthClient({ clientId: CLIENT.clientId, clientSecret: CLIENT.clientSecret, baseUrl: fake.url });
}

test('L32 (a) token 获取与缓存：首次请求获取 token，同 client 后续请求复用（token 端点只调一次）', async () => {
  const fake = await startFake();
  const c = makeClient(fake);
  try {
    const q1 = await c.request('POST', '/v1/quotations', { parcel: { weight: 1 } });
    assert.strictEqual(q1.status, 200, 'quotation 200');
    const q2 = await c.request('POST', '/v1/quotations', { parcel: { weight: 2 } });
    assert.strictEqual(q2.status, 200);
    assert.strictEqual(fake.state.tokenIssued, 1, `token 缓存复用（实际签发 ${fake.state.tokenIssued} 次）`);
    // 请求头带 Bearer
    const res = fake.state.seen.find((s) => s.url === '/v1/quotations');
    assert.match(res.headers.authorization, /^Bearer AT-1-/);
    // OAuth 请求形状
    const tok = fake.state.seen.find((s) => s.url === '/v1/oauth/token');
    assert.ok(/client_id=l32-client/.test(tok.body) && /grant_type=client_credentials/.test(tok.body), 'OAuth 形状（client_credentials）');
    const tokParams = new URLSearchParams(tok.body);
    assert.strictEqual(tokParams.get('client_secret'), CLIENT.clientSecret, 'client_secret 在 OAuth 请求体内（URL 表单解码后精确匹配；传输必需，仅 HTTPS）');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L32 (b) 资源 401 → 刷新一次重试成功；刷新后 token 更新；连续 401（刷新后仍 401）→ 失败不循环', async () => {
  const fake = await startFake();
  const c = makeClient(fake);
  try {
    await c.request('POST', '/v1/quotations', {});
    const t1Issued = fake.state.tokenIssued;
    // 一次 401 → 刷新 → 重试成功
    fake.state.resource401Next = 1;
    const r = await c.request('POST', '/v1/quotations', {});
    assert.strictEqual(r.status, 200, '401 后刷新重试成功');
    assert.strictEqual(fake.state.tokenIssued, t1Issued + 1, '刷新恰好一次');
    // 刷新后仍 401 → 失败抛出不无限循环
    fake.state.resource401Next = 5;
    await assert.rejects(() => c.request('POST', '/v1/quotations', {}), /ERR_3PL_AUTH|401/, '连续 401 失败不循环');
    assert.ok(fake.state.tokenIssued <= t1Issued + 2, '刷新次数有上限（不无限刷新）');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L32 (c) mock：OAuth 400（scope/凭证错）、429、过期缓存强制刷新', async () => {
  const fake = await startFake();
  const c = makeClient(fake);
  try {
    // OAuth 400（凭证错——改 secret）
    const bad = oauth.createOAuthClient({ clientId: CLIENT.clientId, clientSecret: 'wrong', baseUrl: fake.url });
    await assert.rejects(() => bad.request('POST', '/v1/quotations', {}), /ERR_3PL_AUTH|400/, 'OAuth 400 → 显式失败');
    // OAuth 编排 429
    fake.state.oauthFailNext = { code: 429, body: { error: 'rate limited' } };
    await assert.rejects(() => c.request('POST', '/v1/quotations', {}), /ERR_3PL_AUTH|429/, 'OAuth 429 → 显式失败');
    // 过期：强制缓存过期 → 下次请求重新签发
    await c.request('POST', '/v1/quotations', {});
    const before = fake.state.tokenIssued;
    c.expireToken();
    await c.request('POST', '/v1/quotations', {});
    assert.strictEqual(fake.state.tokenIssued, before + 1, '过期后重新签发');
  } finally { await fake.close(); }
}, { timeout: 30000 });

test('L32 (d) secret redaction：错误消息不含 client_secret/access_token', async () => {
  const fake = await startFake();
  const c = oauth.createOAuthClient({ clientId: CLIENT.clientId, clientSecret: 'TOPSECRET-VALUE', baseUrl: fake.url });
  try {
    fake.state.oauthFailNext = { code: 400, body: { error: 'invalid_client', client_secret: 'TOPSECRET-VALUE', access_token: 'LEAKED' } };
    try { await c.request('POST', '/v1/quotations', {}); assert.fail('应失败'); }
    catch (e) {
      const msg = e.message || '';
      assert.ok(!msg.includes('TOPSECRET-VALUE'), '错误不含 client_secret: ' + msg.slice(0, 80));
      assert.ok(!msg.includes('LEAKED'), '错误不含 access_token');
    }
  } finally { await fake.close(); }
}, { timeout: 30000 });
