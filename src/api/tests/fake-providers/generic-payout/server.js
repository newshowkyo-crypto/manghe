/** LOOP-L L28：generic 代付 fake provider——本地 HTTP（127.0.0.1），核验 Idempotency-Key 头、可编排 429/超时/重复请求。 */
const http = require('http');

async function startFakePayout(opts = {}) {
  const state = { seen: [], idem: new Map(), four29: 0, hangMs: 0 };
  const server = http.createServer((req, res) => {
    let chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      state.seen.push({ headers: req.headers, body, at: Date.now() });
      const j = JSON.parse(body || '{}');
      const finish = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (state.hangMs > 0) {
        const t = state.hangMs; state.hangMs = 0;
        return setTimeout(() => { try { finish(200, { payout_txn_id: 'FP-TIMEOUT-' + j.payout_id }); } catch { /* client gone */ } }, t);
      }
      if (state.four29 > 0) { state.four29--; res.writeHead(429, { 'Retry-After': '2' }); return res.end('{"message":"rate limited"}'); }
      // 幂等：同 Idempotency-Key 返回首个 txn（不重复打款）
      const key = req.headers['idempotency-key'];
      if (key && state.idem.has(key)) return finish(200, state.idem.get(key));
      const resp = { payout_txn_id: 'FP-' + j.payout_id + '-' + state.seen.length };
      if (key) state.idem.set(key, resp);
      finish(200, resp);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, url: `http://127.0.0.1:${server.address().port}`, state, close: () => new Promise((r) => server.close(r)) };
}
module.exports = { startFakePayout };
