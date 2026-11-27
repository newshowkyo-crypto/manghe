/**
 * LOOP-L L21：dLocal fake-provider——可编排的本地 HTTP 服务器，按官方 API 形状应答。
 *
 * 仅本地监听（127.0.0.1 随机端口），绝不真实外发。覆盖：
 *   - 创建支付单：POST /payments（V2 签名头核验：Authorization='V2-HMAC-SHA256, Signature: <hex>'，
 *     原文=X-Login+X-Date+body；头不全/签名错 → 401）
 *   - 查单：GET /payments/:id（同签名核验，body=''）
 *   - 通知推送：向编排注册的回调 URL 发送官方通知形状（Signature 头 = HMAC(secret, X-Login+X-Date+body)）
 *   - 错误编排：401（签名错）、429（限流）、5xx（服务端错）、超时（延迟 > 客户端超时）、409（重复 order_id）
 *   - 幂等：X-Idempotency-Key 相同的重复创建返回首个响应
 * 编排 API：state.failNext = { code, times }；state.notifyQueue = [bodyOverride]；state.timeoutMs。
 */
const http = require('http');
const crypto = require('crypto');

/** 按官方签名规则核验请求头 */
function verifyRequestSignature(headers, rawBody, { login, secret }) {
  const date = headers['x-date'] || '';
  const auth = String(headers['authorization'] || '');
  const m = auth.match(/^V2-HMAC-SHA256, Signature: ([0-9a-f]{64})$/i);
  if (!date || !m) return { ok: false, why: 'missing/bad auth or x-date' };
  const expected = crypto.createHmac('sha256', secret).update(String(headers['x-login'] || '') + date + rawBody).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(m[1]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, why: 'signature mismatch' };
  if (headers['x-login'] !== login) return { ok: false, why: 'x-login mismatch' };
  return { ok: true };
}

/**
 * 起 fake dLocal。
 * @param opts { login, secret, appToken? }
 * @returns {{ port, url, state, close(), received: Array, notify(cbUrl, bodyObj), waitNotify(), clearReceived() }}
 */
async function startFakeDlocal(opts = {}) {
  const login = opts.login || 'fake-login';
  const secret = opts.secret || 'fake-secret-0123456789abcdef';
  const state = {
    failNext: null,        // { code, times } — 下一 N 次请求返回该码
    timeoutMs: 0,          // >0 时下一次请求延迟该时长再应答（客户端 15s 超时可触发）
    seenOrderIds: new Map(), // order_id → payment 对象（409 重复创建）
    idempotency: new Map(),  // idem key → 首次响应 JSON
    seq: 0,
  };
  const received = [];
  const notifyWaiters = [];

  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf-8');
      const record = { method: req.method, url: req.url, headers: req.headers, body: rawBody, at: Date.now() };
      received.push(record);

      const respond = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      const maybeFail = () => {
        if (state.failNext && state.failNext.times > 0) {
          state.failNext.times--;
          respond(state.failNext.code, { code: state.failNext.code, message: 'fake-failure' });
          return true;
        }
        return false;
      };

      // 超时编排：挂住连接直到客户端断开
      if (state.timeoutMs > 0) {
        const t = state.timeoutMs; state.timeoutMs = 0;
        req.socket.setTimeout(t + 5000);
        req.socket.on('timeout', () => req.socket.destroy());
        setTimeout(() => { try { if (!res.writableEnded) respond(200, { id: 'late', status: 'PENDING' }); } catch { /* 断开 */ } }, t);
        return;
      }

      // 签名核验（官方形状）——失败一律 401（真实 dLocal 对签名错返回 401）
      const v = verifyRequestSignature(req.headers, rawBody, { login, secret });
      if (!v.ok) return respond(401, { code: 401, message: 'invalid signature: ' + v.why });

      if (maybeFail()) return;

      if (req.method === 'POST' && req.url === '/payments') {
        // 幂等键
        const idem = req.headers['x-idempotency-key'];
        if (idem && state.idempotency.has(idem)) return respond(200, state.idempotency.get(idem));
        let j = null; try { j = JSON.parse(rawBody); } catch { /* fallthrough */ }
        if (!j || !j.order_id) return respond(400, { code: 400, message: 'bad request' });
        if (state.seenOrderIds.has(j.order_id)) return respond(409, { code: 409, message: 'duplicate order_id' });
        state.seq++;
        const payment = { id: 'FP-' + state.seq, payment_id: 'FP-' + state.seq, status: 'PENDING', order_id: j.order_id, redirect_url: `http://127.0.0.1/fake-pay/FP-${state.seq}`, amount: j.amount, currency: j.currency };
        state.seenOrderIds.set(j.order_id, payment);
        if (idem) state.idempotency.set(idem, payment);
        return respond(201, payment);
      }

      const mGet = req.url.match(/^\/payments\/([^/?]+)/);
      if (req.method === 'GET' && mGet) {
        for (const p of state.seenOrderIds.values()) {
          if (p.id === mGet[1]) return respond(200, p);
        }
        return respond(404, { code: 404, message: 'payment not found' });
      }

      respond(404, { code: 404, message: 'unknown route' });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  return {
    port,
    url: `http://127.0.0.1:${port}`,
    state,
    received,
    clearReceived: () => { received.length = 0; },
    /** 推送官方形状通知到回调 URL（Signature 头无前缀，原文=login+date+body） */
    notify(cbUrl, bodyObj) {
      const body = JSON.stringify(bodyObj);
      const date = new Date().toISOString();
      const signature = crypto.createHmac('sha256', secret).update(login + date + body).digest('hex');
      return fetch(cbUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Login': login, 'X-Date': date, 'Signature': signature }, body }).then(async (r) => ({ status: r.status, body: await r.text() }));
    },
    /** 等待下一个收到的请求（供通知时序断言） */
    waitNotify: () => new Promise((r) => notifyWaiters.push(r)),
    close: () => new Promise((r) => server.close(r)),
  };
}

module.exports = { startFakeDlocal, verifyRequestSignature };
