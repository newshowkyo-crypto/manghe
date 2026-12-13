// Skydropx 3PL Provider（墨西哥多承运商聚合：Estafeta/PaquetExpress/99minutos/DHL/FedEx 一个 API 全覆盖）
// 官方墨西哥接口使用 OAuth 和 /api/v1。自有网关保留旧版地址、报价和面单格式。
// https://pro.skydropx.com/es-MX/api-docs/ 仍需商户沙箱验收。
const FLOW = ['queued', 'picked', 'in_transit', 'delivered'];
const credentials = require('../../lib/credential-resolver');

function ready() {
  // M07：OAuth 主凭证（CLIENT_ID/SECRET）或旧 API_KEY 任一即可——主链凭证路径统一后语义不变
  return !!((credentials.readRuntime('SKYDROPX_CLIENT_ID') && credentials.readRuntime('SKYDROPX_CLIENT_SECRET')) || credentials.readRuntime('SKYDROPX_API_KEY'));
}

function baseUrl() {
  const url = credentials.readRuntime('SKYDROPX_URL', 'https://api-pro.skydropx.com/api').replace(/\/+$/, '');
  return url === 'https://api-pro.skydropx.com' ? url + '/api' : url;
}

/**
 * LOOP-L L32：Skydropx OAuth2 client_credentials 客户端。
 * 官方 pro API 用 OAuth token（[SKYDROPX-NOT-VERIFIED] 端点 /v1/oauth/token 以沙箱实测为准）：
 *   POST /v1/oauth/token  application/x-www-form-urlencoded
 *   grant_type=client_credentials&client_id=…&client_secret=…&scope=…
 *   → { access_token, token_type:'Bearer', expires_in }
 * 行为（卡面）：
 *   - token 缓存至过期（提前 60s 余量）；同 client 复用
 *   - 资源请求 401 → 刷新一次重试；刷新后仍 401 → 显式失败（不循环）
 *   - OAuth 端点 400/429/5xx → ERR_3PL_AUTH 显式失败
 *   - secret redaction：错误消息只含响应 error 字段与状态码，不含 client_secret/access_token
 * 凭证来源：SKYDROPX_CLIENT_ID / SKYDROPX_CLIENT_SECRET（未配则回退 SKYDROPX_API_KEY 作为 Bearer 直用——
 * 旧 API Key 形态兼容；两者都缺 → createOAuthClient 的 client 不可用，ready() 维持原语义）
 */
function createOAuthClient({ clientId, clientSecret, baseUrl: baseOverride, scope } = {}) {
  // M12：全缺凭证显式失败（返回 null）——不构造静默坏对象（拿去请求会 ERR_3PL_AUTH 401 而非明确 NOT_READY）
  if (!clientId || !clientSecret) return null;
  let cached = null; // { token, expiresAt }
  let refreshing = null; // 并发去重：同 client 并发请求共享一次刷新
  const endpoint = (baseOverride || baseUrl()).replace(/\/+$/, '');
  const base = () => endpoint;
  const pro = new URL(endpoint).hostname === 'api-pro.skydropx.com';

  async function fetchToken() {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId || '',
      client_secret: clientSecret || '',
      ...(scope ? { scope } : {}),
    }).toString();
    const resp = await fetch(base() + '/v1/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': pro ? 'application/json' : 'application/x-www-form-urlencoded' },
      redirect: 'error',
      body: pro ? JSON.stringify({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' }) : body,
      signal: AbortSignal.timeout(10000),
    }).catch((e) => {
      throw Object.assign(new Error('ERR_3PL_AUTH: oauth http error (' + e.message.slice(0, 40) + ')'), { code: 'ERR_3PL_AUTH', businessCode: 503 });
    });
    const j = await resp.json().catch(() => null);
    if (!resp.ok || !j || !j.access_token) {
      throw Object.assign(new Error('ERR_3PL_AUTH: oauth failed (' + resp.status + ')'), { code: 'ERR_3PL_AUTH', businessCode: 502 });
    }
    cached = { token: String(j.access_token), expiresAt: Date.now() + Math.max(60, Number(j.expires_in) || 3600) * 1000 - 60000 };
    return cached.token;
  }

  async function getToken(force) {
    if (!force && cached && Date.now() < cached.expiresAt) return cached.token;
    if (refreshing) return refreshing; // 并发去重
    refreshing = fetchToken().finally(() => { refreshing = null; });
    return refreshing;
  }

  /** 资源请求：带 Bearer；401 → 强制刷新一次重试；再 401 → 显式失败 */
  async function request(method, path, bodyObj) {
    const doReq = async (token) => fetch(base() + path, {
      method, redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: bodyObj ? JSON.stringify(bodyObj) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    let resp = await doReq(await getToken(false)).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
    if (resp.status === 401) {
      resp = await doReq(await getToken(true)).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
      if (resp.status === 401) {
        throw Object.assign(new Error('ERR_3PL_AUTH: resource 401 after token refresh (no retry loop)'), { code: 'ERR_3PL_AUTH', businessCode: 502 });
      }
    }
    const j = await resp.json().catch(() => null);
    return { status: resp.status, ok: resp.ok, body: j };
  }

  return {
    request, pro,
    getToken: () => getToken(false),
    expireToken: () => { if (cached) cached.expiresAt = Date.now() - 1; },
    // L34：自定义头请求（Idempotency-Key 等）——复用 token 缓存与 401 刷新语义
    async requestWithHeaders(method, path, bodyObj, extraHeaders = {}) {
      const doReq = async (token) => fetch(base() + path, {
        method, redirect: 'error',
        headers: { ...extraHeaders, Authorization: 'Bearer ' + token },
        body: bodyObj ? JSON.stringify(bodyObj) : undefined,
        signal: AbortSignal.timeout(15000),
      });
      let resp = await doReq(await getToken(false)).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
      if (resp.status === 401) {
        resp = await doReq(await getToken(true)).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
        if (resp.status === 401) throw Object.assign(new Error('ERR_3PL_AUTH: resource 401 after token refresh'), { code: 'ERR_3PL_AUTH', businessCode: 502 });
      }
      const j = await resp.json().catch(() => null);
      return { status: resp.status, ok: resp.ok, body: j };
    },
  };
}

/** M07：主链凭证路径统一——OAuth 主凭证优先，旧 API_KEY 兼容回退。
 *  有 SKYDROPX_CLIENT_ID/SECRET → 共享 OAuth client（token 缓存/401 刷新由 client 承担）；
 *  仅 SKYDROPX_API_KEY → Bearer 直用（旧形态兼容）；两者全缺 → null（调用方 NOT_READY 阻断）。 */
let shared;
function oauthClient() {
  const clientId = credentials.readRuntime('SKYDROPX_CLIENT_ID');
  const clientSecret = credentials.readRuntime('SKYDROPX_CLIENT_SECRET');
  const endpoint = baseUrl();
  if (!clientId || !clientSecret) { shared = null; return null; }
  if (shared?.id !== clientId || shared.secret !== clientSecret || shared.endpoint !== endpoint) {
    shared = { id: clientId, secret: clientSecret, endpoint, client: createOAuthClient({ clientId, clientSecret, baseUrl: endpoint }) };
  }
  return shared.client;
}

function shipmentClient() {
  const client = oauthClient();
  if (client) return client;
  const key = credentials.readRuntime('SKYDROPX_API_KEY');
  if (!key) return null;
  const endpoint = baseUrl();
  async function request(method, path, body, headers = {}) {
    const resp = await fetch(endpoint + path, { method, redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...headers, Authorization: 'Bearer ' + key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    return { ok: resp.ok, status: resp.status, body: await resp.json().catch(() => null) };
  }
  return { request, requestWithHeaders: request };
}

function sender() {
  const { readRuntime } = credentials;
  return {
    name: readRuntime('SHIP_FROM_NAME', 'Blindbox MX'), phone: readRuntime('SHIP_FROM_PHONE'), street: readRuntime('SHIP_FROM_STREET'),
    city: readRuntime('SHIP_FROM_CITY', 'CDMX'), state: readRuntime('SHIP_FROM_STATE', 'CDMX'), postal_code: readRuntime('SHIP_FROM_ZIP', '01000'),
    country: 'MX', district: readRuntime('SHIP_FROM_DISTRICT'), email: readRuntime('SHIP_FROM_EMAIL'),
    company: readRuntime('SHIP_FROM_COMPANY'), reference: readRuntime('SHIP_FROM_REFERENCE'),
  };
}

/** 统一请求入口：OAuth 态走 client.requestWithHeaders（含 401 单次重试）；旧 key 态 Bearer 直用 */
async function authedFetch(method, path, bodyObj, extraHeaders = {}) {
  const client = oauthClient();
  if (client) {
    const resp = await client.requestWithHeaders(method, path, bodyObj, extraHeaders);
    return { ok: resp.ok, status: resp.status, body: resp.body };
  }
  const hasBody = method !== 'GET' && bodyObj !== undefined;
  const resp = await fetch(baseUrl() + path, {
    method,
    headers: { ...extraHeaders, ...(hasBody ? { 'Content-Type': 'application/json' } : {}), Authorization: 'Bearer ' + credentials.readRuntime('SKYDROPX_API_KEY') },
    ...(hasBody ? { body: JSON.stringify(bodyObj) } : {}),
    signal: AbortSignal.timeout(15000),
  }).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
  const body = await resp.json().catch(() => null);
  return { ok: resp.ok, status: resp.status, body };
}

/** 创建面单：返回 label_no（= tracking_number）。形状不符显式失败（不造假面单）
 *  payload 由调用方（3pl/index.js）传 { address: {name,phone,street,city,state,postcode,country}, parcel: {weight_kg, description} } */
async function createLabel(carrier, payload = {}) {
  if (!ready()) {
    const e = new Error('ERR_3PL_NOT_READY: TPL_MODE=skydropx pero faltan credenciales (SKYDROPX_CLIENT_ID/CLIENT_SECRET o SKYDROPX_API_KEY)');
    e.code = 'ERR_3PL_NOT_READY';
    e.businessCode = 503;
    throw e;
  }
  const a = payload.address || {};
  const body = { // [SKYDROPX-NOT-VERIFIED] 字段名以沙箱实测为准
    carrier: carrier === 'dhl' ? 'DHL' : carrier === 'fedex' ? 'FEDEX' : 'ESTAFETA',
    origin_address: sender(),
    destination_address: { name: a.name, phone: a.phone, street: a.street, city: a.city, state: a.state, postal_code: a.postcode, country: a.country || 'MX' },
    parcel: { weight: String(payload.parcel && payload.parcel.weight_kg || 1), height: String(payload.parcel && payload.parcel.height_cm || 10), width: String(payload.parcel && payload.parcel.width_cm || 10), length: String(payload.parcel && payload.parcel.length_cm || 10), content: (payload.parcel && payload.parcel.description) || 'premio' },
  };
  const resp = await authedFetch('POST', '/v1/shipments', body);
  if (!resp.ok) {
    const reason = (resp.body && (resp.body.error || resp.body.message)) || ('http ' + resp.status);
    throw Object.assign(new Error(`ERR_3PL_CREATE: ${resp.status} (${String(reason).slice(0, 60)})`), { code: 'ERR_3PL_CREATE', businessCode: 502, httpStatus: resp.status });
  }
  const j = resp.body;
  const labelNo = j && (j.tracking_number || (j.data && (j.data.tracking_number || j.data.trackingNumber)) || j.trackingNumber);
  if (!labelNo) {
    throw Object.assign(new Error('ERR_3PL_SHAPE: la respuesta de Skydropx no trae tracking_number (verifica el nombre del campo en sandbox; api-docs: pro.skydropx.com/es-MX/api-docs)'), { code: 'ERR_3PL_SHAPE', businessCode: 503 });
  }
  // 面单 PDF 由运营在 Skydropx 面板/label_url 打印；本地存 label_url 供后续发货页引用（j.label_url || j.data.label_url）
  return String(labelNo);
}

/** 轨迹推进：真实聚合平台由 webhook/轮询推进；skydropx 态本地不推步（与 estafeta 态一致） */
function advance(status) {
  return status;
}

async function trackingStatus(row) {
  const path = new URL(baseUrl()).hostname === 'api-pro.skydropx.com'
    ? '/v1/shipments/tracking?tracking_number=' + encodeURIComponent(row.label_no) + '&carrier_name=' + encodeURIComponent(row.carrier)
    : '/v1/shipments/' + encodeURIComponent(row.label_no) + '/track';
  const response = await authedFetch('GET', path);
  if (!response.ok) return null;
  const j = response.body;
  if (!Array.isArray(j?.data)) return j?.status || j?.data?.status || null;
  return j.data.map(e => e.attributes).filter(Boolean).sort((a,b) => Date.parse(b.date) - Date.parse(a.date))[0]?.status || null;
}

async function queryStatus(carrier, shippingRow) {
  if (!ready()) return { code: 'ERR_3PL_NOT_READY', status: null }
  // [SKYDROPX-NOT-VERIFIED] 沙箱联调须核对状态字段映射
  try {
    const value = String(await trackingStatus(shippingRow) || '').toLowerCase()
    // M09：与 webhook parseEvent 同一张映射表（callback-3pl.STATUS_MAP 导出）——双入口同判
    const { STATUS_MAP } = require('../../routes/callback-3pl');
    return STATUS_MAP[value] || null
  } catch { return { code: 'ERR_3PL_NOT_READY', status: null } }
}


async function trackView(shippingRow) {
  let providerStatus = null;
  if (ready() && shippingRow.label_no) {
    try {
      providerStatus = await trackingStatus(shippingRow);
    } catch { /* provider 不可用 → 回退本地 */ }
  }
  const idx = FLOW.indexOf(shippingRow.status);
  return {
    shipping_id: shippingRow.shipping_id,
    label_no: shippingRow.label_no,
    carrier: shippingRow.carrier,
    status: shippingRow.status,
    provider_status: providerStatus,
    steps: FLOW.map((s, i) => ({ state: s, passed: i <= idx, current: i === idx })),
    eta_days: '2-5',
  };
}

// = { name: 'skydropx', ready, createLabel, advance, queryStatus, trackView, createOAuthClient };

/**
 * LOOP-L L33：报价与 rate 选择。
 * createQuotation(client, { address, parcel }) → POST /v1/quotations（[SKYDROPX-NOT-VERIFIED] 沙箱实测为准）
 *   body { origin_address, destination_address, parcel }（与 createLabel 同形状）
 *   → { data: [{ total, carrier, service, …}, …] }
 * selectRate(quotation, { carrier, service }) → 命中项；未命中返回 null（调用方阻断建单，不猜测）。
 * validateShipmentFields({ address, parcel }) → 字段校验错误数组（空=合法）：
 *   address: name/phone/street/city/state/postcode 非空；postcode 5 位数字（MX）
 *   parcel: weight_kg 0<w≤30；尺寸 1≤cm≤120
 */
function validateShipmentFields({ address = {}, parcel = {} } = {}) {
  const errs = [];
  for (const k of ['name', 'phone', 'street', 'city', 'state', 'postcode']) {
    if (!String(address[k] || '').trim()) errs.push('address.' + k + ' es obligatorio');
  }
  if (address.postcode && !/^\d{5}$/.test(String(address.postcode))) errs.push('address.postcode debe ser 5 dígitos (MX)');
  const w = Number(parcel.weight_kg);
  if (!(w > 0 && w <= 30)) errs.push('parcel.weight_kg debe estar en (0, 30]');
  for (const k of ['height_cm', 'width_cm', 'length_cm']) {
    const v = Number(parcel[k]);
    if (!(v >= 1 && v <= 120)) errs.push('parcel.' + k + ' debe estar en [1, 120]');
  }
  return errs;
}

/** 从报价响应选 rate：carrier 大写匹配（dhl→DHL/fedex→FEDEX/estafeta→ESTAFETA 等），service 可选精确匹配 */
function selectRate(quotation, { carrier, service } = {}) {
  const rows = (quotation && (quotation.data || quotation.rates || quotation)) || [];
  const list = Array.isArray(rows) ? rows : [];
  const wantCarrier = String(carrier || '').toUpperCase();
  const wantService = String(service || '').toUpperCase();
  for (const r of list) {
    if (r.success === false) continue;
    const rc = String(r.carrier || r.carrier_name || r.provider_name || '').toUpperCase();
    const rs = String(r.service || r.service_name || r.name || '').toUpperCase();
    if (rc === wantCarrier && (!wantService || rs === wantService)) return r.provider_name ? { ...r, carrier: rc, service: r.provider_service_name } : r;
  }
  return null;
}

/** 报价（经 OAuth client）；字段不合法直接 422 抛出（不发起网络） */
async function createQuotation(client, { address, parcel } = {}) {
  const errs = validateShipmentFields({ address, parcel });
  if (errs.length) {
    const e = new Error('ERR_3PL_FIELDS: ' + errs.join('; '));
    e.code = 'ERR_3PL_FIELDS';
    e.businessCode = 422;
    throw e;
  }
  const body = {
    origin_address: sender(),
    destination_address: { name: address.name, phone: address.phone, street: address.street, city: address.city, state: address.state, postal_code: address.postcode, country: address.country || 'MX' },
    parcel: { weight: String(parcel.weight_kg || 1), height: String(parcel.height_cm || 10), width: String(parcel.width_cm || 10), length: String(parcel.length_cm || 10), content: parcel.description || 'premio' },
  };
  if (client.pro) {
    const area = a => ({ country_code: 'MX', postal_code: a.postal_code || a.postcode, area_level1: a.state, area_level2: a.city, area_level3: a.district });
    const quotation = { address_from: area(body.origin_address), address_to: area(address),
      parcels: [{ weight: parcel.weight_kg, height: parcel.height_cm, width: parcel.width_cm, length: parcel.length_cm }] };
    let result = await client.request('POST', '/v1/quotations', { quotation });
    for (let i = 0; result.ok && result.body?.is_completed === false && result.body.id && i < 6; i++) {
      await new Promise(resolve => setTimeout(resolve, 750));
      result = await client.request('GET', '/v1/quotations/' + encodeURIComponent(result.body.id));
    }
    if (!result.ok || !result.body?.rates || result.body.is_completed === false) {
      throw Object.assign(new Error('ERR_3PL_QUOTE: cotización no disponible'), { businessCode: 502 });
    }
    return result.body;
  }
  const r = await client.request('POST', '/v1/quotations', body);
  if (!r.ok) {
    throw Object.assign(new Error('ERR_3PL_QUOTE: quotation http ' + r.status), { code: 'ERR_3PL_QUOTE', businessCode: 502 });
  }
  return r.body;
}

// = { name: 'skydropx', ready, createLabel, advance, queryStatus, trackView, createOAuthClient, createQuotation, selectRate, validateShipmentFields };

/**
 * LOOP-L L34：建单（带 Provider 幂等键 + 响应持久化字段）。
 * createShipment(client, carrier, payload, { idempotencyKey }) → POST /v1/shipments
 *   头 Idempotency-Key=idempotencyKey（重试同键 Provider 返回首个建单，不重复出面单）
 *   → { tracking_number|data.tracking_number, label_url|data.label_url, id|data.id, status|data.status }
 * 返回 { labelNo, providerRequestId, labelUrl, rawStatus, raw }（raw 不含凭证）。
 * 409 重复 / 422 字段错 / 5xx / 超时映射为 ERR_3PL_* 业务错误。
 */
async function createShipment(client, carrier, payload = {}, { idempotencyKey } = {}) {
  const a = payload.address || {};
  const body = {
    carrier: carrier === 'dhl' ? 'DHL' : carrier === 'fedex' ? 'FEDEX' : 'ESTAFETA',
    origin_address: sender(),
    destination_address: { name: a.name, phone: a.phone, street: a.street, city: a.city, state: a.state, postal_code: a.postcode, country: a.country || 'MX' },
    parcel: { weight: String(payload.parcel && payload.parcel.weight_kg || 1), height: String(payload.parcel && payload.parcel.height_cm || 10), width: String(payload.parcel && payload.parcel.width_cm || 10), length: String(payload.parcel && payload.parcel.length_cm || 10), content: (payload.parcel && payload.parcel.description) || 'premio' },
  };
  // N01：主链 quotation → rate → shipment——调用方传入选中 rate 时，把 rate 溯源字段带进建单 body
  //（[SKYDROPX-NOT-VERIFIED] 官方字段名以沙箱实测为准；rate 引用保证建单用的是报价返回的 rate 而非本地猜测）
  if (payload.rate && typeof payload.rate === 'object') {
    const rt = payload.rate;
    body.rate = {
      reference: rt.id || rt.rate_id || rt.reference || null,
      carrier: rt.carrier || rt.carrier_name || null,
      service: rt.service || rt.service_name || null,
      total: rt.total ?? rt.amount ?? null,
      currency: rt.currency || rt.currency_code || 'MXN',
      destination: { postal_code: a.postcode || null },
    };
  }
  const headers = { 'Content-Type': 'application/json' };
  if (idempotencyKey) headers['Idempotency-Key'] = String(idempotencyKey).slice(0, 64);
  if (client.pro) {
    const from = body.origin_address;
    const shipment = {
      rate_id: payload.rate.id, unique_shipment: true,
      address_from: { street1: from.street, name: from.name, company: from.company, phone: from.phone, email: from.email, reference: from.reference },
      address_to: { street1: a.street, name: a.name, company: a.name, phone: a.phone, email: a.email || from.email },
      packages: [{ package_number: '1', package_protected: false, consignment_note: credentials.readRuntime('SHIP_CONSIGNMENT_NOTE'), package_type: credentials.readRuntime('SHIP_PACKAGE_TYPE') }],
    };
    const result = await client.requestWithHeaders('POST', '/v1/shipments/', { shipment }, headers);
    if (!result.ok || !result.body?.data?.id) throw Object.assign(new Error('ERR_3PL_CREATE: ' + result.status), { businessCode: 502 });
    return shipmentResult(result.body);
  }
  const resp = await client.requestWithHeaders('POST', '/v1/shipments', body, headers);
  if (!resp.ok) {
    // L34：非 2xx（409 重复 / 422 字段错 / 5xx / …）→ 显式业务错误（含状态码与 provider error），不造假面单
    const reason = (resp.body && (resp.body.error || resp.body.message)) || ('http ' + resp.status);
    throw Object.assign(new Error(`ERR_3PL_CREATE: ${resp.status} (${String(reason).slice(0, 60)})`), { code: 'ERR_3PL_CREATE', businessCode: 502, httpStatus: resp.status });
  }
  const j = resp.body;
  const labelNo = j && (j.tracking_number || (j.data && (j.data.tracking_number || j.data.trackingNumber)) || j.trackingNumber);
  if (!labelNo) {
    throw Object.assign(new Error('ERR_3PL_SHAPE: la respuesta de Skydropx no trae tracking_number (verifica el nombre del campo en sandbox; api-docs: pro.skydropx.com/es-MX/api-docs)'), { code: 'ERR_3PL_SHAPE', businessCode: 503 });
  }
  const data = (j && j.data) || {};
  return {
    labelNo: String(labelNo),
    providerRequestId: String(j.id || data.id || j.request_id || labelNo),
    labelUrl: j.label_url || data.label_url || null,
    rawStatus: String(j.status || data.status || '') || null,
    raw: j,
  };
}

function shipmentResult(body) {
  const { id, attributes } = body.data;
  const parcel = body.included?.find(item => item.attributes?.tracking_number)?.attributes;
  const labelNo = parcel?.tracking_number || attributes?.master_tracking_number || null;
  return { providerRequestId: String(id), labelNo, labelUrl: parcel?.label_url || null, raw: { status: attributes?.workflow_status } };
}

async function pendingLabel(id) {
  const result = await authedFetch('GET', '/v1/shipments/' + encodeURIComponent(id));
  return result.ok && result.body?.data?.id === id ? shipmentResult(result.body) : null;
}

module.exports = { name: 'skydropx', shipmentClient, pendingLabel, ready, createLabel, advance, queryStatus, trackView, createOAuthClient, createQuotation, selectRate, validateShipmentFields, createShipment };
