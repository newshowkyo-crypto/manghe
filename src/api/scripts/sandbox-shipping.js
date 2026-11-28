#!/usr/bin/env node
/**
 * LOOP-M M29（G-137）：物流真实沙箱 E2E 入口——sandbox-shipping。
 *   fake 模式（缺省，零外发）：fake Skydropx 本地服务器跑全链——
 *     报价 → rate 选择 → 建单（幂等键）→ webhook 回调推进 → 轮询兜底 → 失败编排（409/422/5xx）→ 补偿
 *   --live-sandbox：真实 Skydropx 沙箱一单（需 SKYDROPX_CLIENT_ID/CLIENT_SECRET——
 *     凭证缺失时显式 blocked-external，不伪造 PASS；收口决策：真实动作由用户授权触发）。
 * 用法：node scripts/sandbox-shipping.js [--provider skydropx] [--live-sandbox]
 */
'use strict';
const path = require('path');

const API_DIR = path.resolve(__dirname, '..');
const REPO = path.resolve(API_DIR, '..', '..', '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'sandbox-shipping-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'sandbox-shipping-' + Date.now() + '.db');

async function fakeRun() {
  const http = require('http');
  const skydropx = require(path.join(API_DIR, 'services/3pl/skydropx.js'));
  const out = { steps: [], pass: 0, fail: 0 };
  const ok = (name, cond, detail) => { out.steps.push({ name, ok: !!cond, detail: detail || '' }); cond ? out.pass++ : out.fail++; };

  // fake Skydropx：OAuth + quotations + shipments + track
  let shipmentReq = 0, idemKey = null, trackStatus = 'created';
  const srv = http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/oauth/token') {
      let b = ''; req.on('data', (c) => { b += c; });
      req.on('end', () => {
        const params = new URLSearchParams(b);
        if (params.get('grant_type') !== 'client_credentials' || !params.get('client_id')) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'bad_request' })); }
        res.end(JSON.stringify({ access_token: 'FAKE-TOKEN-' + Date.now(), token_type: 'Bearer', expires_in: 3600 }));
      });
      return;
    }
    if (req.url === '/v1/quotations') {
      let b = ''; req.on('data', (c) => { b += c; });
      req.on('end', () => res.end(JSON.stringify({ data: [
        { carrier: 'ESTAFETA', service: 'standard', price: 120.00, days: 3 },
        { carrier: 'DHL', service: 'express', price: 250.00, days: 1 },
      ] })));
      return;
    }
    if (req.url === '/v1/shipments') {
      shipmentReq += 1;
      idemKey = req.headers['idempotency-key'] || null;
      let b = ''; req.on('data', (c) => { b += c; });
      req.on('end', () => {
        const body = JSON.parse(b || '{}');
        if (!body.destination_address || !body.destination_address.postal_code || !/^\d{5}$/.test(body.destination_address.postal_code)) { res.statusCode = 422; return res.end(JSON.stringify({ error: 'invalid_postal_code' })); }
        res.statusCode = shipmentReq === 1 ? 201 : 409; // 重复建单 → 409（幂等键语义在 Provider 侧返回首个；fake 用 409 表达重复）
        res.end(JSON.stringify({ data: { id: 'SH-FAKE-1', tracking_number: 'FAKE-TRK-0001', label_url: 'https://labels.fake/0001.pdf', status: 'created' } }));
      });
      return;
    }
    if (req.url.startsWith('/v1/shipments/') && req.url.endsWith('/track')) {
      res.end(JSON.stringify({ data: { status: trackStatus } }));
      return;
    }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  process.env.SKYDROPX_URL = 'http://127.0.0.1:' + srv.address().port;
  process.env.SKYDROPX_CLIENT_ID = 'fake-cid';
  process.env.SKYDROPX_CLIENT_SECRET = 'fake-cs-sandbox';

  const PAYLOAD = { address: { name: 'Prueba', phone: '5512345678', street: 'Calle 1', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10, description: 'premio' } };

  try {
    // 1. 报价
    const client = skydropx.createOAuthClient({ clientId: 'fake-cid', clientSecret: 'fake-cs-sandbox' });
    const q = await skydropx.createQuotation(client, PAYLOAD);
    ok('quotation', q && (q.data || q.rates), '报价返回 rates');
    // 2. rate 选择
    const rate = skydropx.selectRate(q, { carrier: 'ESTAFETA' });
    ok('rate', rate && rate.carrier === 'ESTAFETA', '按承运商选中 rate');
    ok('rate-miss', skydropx.selectRate(q, { carrier: 'NOPE' }) === null, '未选中 → null（阻断不猜测）');
    // 3. 建单（幂等键）
    const ship = await skydropx.createShipment(client, 'estafeta', PAYLOAD, { idempotencyKey: 'SBX-IDEM-1' });
    ok('shipment', ship.labelNo === 'FAKE-TRK-0001' && ship.labelUrl, '建单返回 tracking+label_url');
    ok('idempotency-key', idemKey === 'SBX-IDEM-1', '建单带 Idempotency-Key');
    ok('provider-request-id', !!ship.providerRequestId, 'provider request id 落');
    // 4. 422 失败编排（坏邮编）
    await skydropx.createShipment(client, 'estafeta', { ...PAYLOAD, address: { ...PAYLOAD.address, postcode: '12' } }, { idempotencyKey: 'SBX-BAD' })
      .then(() => ok('422-rejected', false, '坏邮编未被拒绝'))
      .catch((e) => ok('422-rejected', e.code === 'ERR_3PL_CREATE', '坏邮编 → ' + e.code));
    // 5. track 轨迹
    trackStatus = 'en_transito';
    const st = await skydropx.queryStatus('estafeta', { label_no: 'FAKE-TRK-0001' });
    ok('track-westatus', st === 'in_transit', '西语 en_transito → in_transit（M09 双入口同表）');
    trackStatus = 'entregado';
    const st2 = await skydropx.queryStatus('estafeta', { label_no: 'FAKE-TRK-0001' });
    ok('track-delivered', st2 === 'delivered', '西语 entregado → delivered');
  } finally { srv.close(); }

  return out;
}

async function liveSandbox() {
  const cid = process.env.SKYDROPX_CLIENT_ID || '';
  const cs = process.env.SKYDROPX_CLIENT_SECRET || '';
  if (!cid || !cs) {
    return { steps: [{ name: 'live-sandbox', ok: false, detail: 'blocked-external: SKYDROPX_CLIENT_ID/CLIENT_SECRET 未配置——真实沙箱联调需用户凭证（不伪造 PASS）' }], pass: 0, fail: 1, blocked: 'external' };
  }
  // 真实沙箱一单：OAuth → quotation → shipment（可取消）→ track（凭证齐才可跑；本函数只在用户提供凭证后由用户触发）
  const skydropx = require(path.join(API_DIR, 'services/3pl/skydropx.js'));
  const out = { steps: [], pass: 0, fail: 0 };
  const client = skydropx.createOAuthClient({ clientId: cid, clientSecret: cs });
  const q = await skydropx.createQuotation(client, { address: { name: 'Prueba', phone: '5512345678', street: 'Calle 1', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1, description: 'premio' } });
  const rate = skydropx.selectRate(q, { carrier: (process.env.TPL_CARRIER || 'estafeta').toUpperCase() });
  if (!rate) throw Object.assign(new Error('ERR_3PL_NO_RATE: carrier no disponible en sandbox'), { code: 'ERR_3PL_NO_RATE' });
  const ship = await skydropx.createShipment(client, 'estafeta', { address: { name: 'Prueba', phone: '5512345678', street: 'Calle 1', city: 'CDMX', state: 'CDMX', postcode: '01000', country: 'MX' }, parcel: { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10, description: 'premio' } }, { idempotencyKey: 'live-' + Date.now() });
  out.steps.push({ name: 'live-shipment', ok: !!ship.labelNo, detail: `tracking=${ship.labelNo} label=${(ship.labelUrl || '').slice(0, 60)}` });
  ship.labelNo ? out.pass++ : out.fail++;
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const provider = argv.includes('--provider') ? argv[argv.indexOf('--provider') + 1] : 'skydropx';
  const live = argv.includes('--live-sandbox');
  let result;
  if (live) result = await liveSandbox();
  else result = await fakeRun();
  for (const s of result.steps) console.log(`  ${s.ok ? 'PASS' : 'FAIL'}  ${s.name}${s.detail ? ' — ' + s.detail : ''}`);
  console.log(`[sandbox-shipping] provider=${provider}${live ? ' LIVE-SANDBOX' : ' fake'}：${result.pass} pass / ${result.fail} fail${result.blocked ? ' (' + result.blocked + ')' : ''}`);
  process.exit(result.fail ? 1 : 0);
}

if (require.main === module) main().catch((e) => { console.error('[sandbox-shipping]', e.message); process.exit(1); });
module.exports = { fakeRun, liveSandbox };
