// 3PL Provider 抽象（L06；D-J1 生产禁 mock 面单；多 Provider 编排版）
// TPL_MODE=mock（缺省）| estafeta | skydropx；mock 态生产拒绝（逃生门仅预发）
//   estafeta=直连 Estafeta 官方 API（ESTAFETA_KEY）
//   skydropx=墨西哥多承运商聚合（SKYDROPX_API_KEY 一个 key 发 Estafeta/PaquetExpress/99minutos/DHL/FedEx——推荐）
// 接口形状与 3pl-mock 保持一致：createLabel(carrier, payload) / advance(status) / trackView(row)
// 真实态 createLabel/trackView 为 async（路由内 await；mock 同步返回值 await 兼容）
const mock = require('./mock');
const estafeta = require('./estafeta');
const skydropx = require('./skydropx');
const { isProd, mockAllowedInProd } = require('../../lib/mock-guard');

const REAL_PROVIDERS = { estafeta, skydropx };

const { readRuntime } = require('../../lib/credential-resolver');
function carrier() { return mode() === 'estafeta' ? 'estafeta' : readRuntime('TPL_CARRIER', 'estafeta'); }

function mode() {
  const selected = readRuntime('TPL_MODE', 'mock');
  return Object.hasOwn(REAL_PROVIDERS, selected) ? selected : 'mock';
}

function assertUsable(name) {
  const m = mode();
  if (m !== 'mock') {
    if (!REAL_PROVIDERS[m].ready()) {
      const e = new Error(`ERR_3PL_NOT_READY: TPL_MODE=${m} sin credenciales configuradas (${m === 'skydropx' ? 'SKYDROPX_API_KEY' : 'ESTAFETA_KEY'})`);
      e.code = 'ERR_3PL_NOT_READY';
      e.businessCode = 503;
      throw e;
    }
    return;
  }
  if (isProd() && !mockAllowedInProd()) {
    const e = new Error(`ERR_MOCK_IN_PROD: ${name} no está disponible en producción (guías y rastreo simulados); configura TPL_MODE=skydropx (recomendado, una sola key para todos los transportistas) o estafeta, o ALLOW_MOCK_IN_PROD=1 (solo preproducción)`);
    e.code = 'ERR_MOCK_IN_PROD';
    e.businessCode = 503;
    throw e;
  }
}

async function createLabel(carrier, payload) {
  assertUsable('3pl');
  const m = mode();
  if (m === 'mock') return mock.createLabel(carrier);
  return REAL_PROVIDERS[m].createLabel(carrier, payload);
}

/** 真实态本地不推步（webhook/轮询联调期接）；mock 态保持每查询 +1 步 */
function advance(status) {
  const m = mode();
  if (m === 'mock') return mock.advance(status);
  return REAL_PROVIDERS[m].advance(status);
}

async function queryStatus(carrierName, row) {
  assertUsable('3pl')
  const m = mode()
  if (m === 'mock') return row.status
  if (typeof REAL_PROVIDERS[m].queryStatus !== 'function') return { code: 'ERR_3PL_NOT_READY', status: null }
  return REAL_PROVIDERS[m].queryStatus(carrierName, row)
}

async function trackView(row) {
  assertUsable('3pl')
  const m = mode()
  if (m === 'mock') return mock.trackView(row)
  return REAL_PROVIDERS[m].trackView(row)
}

module.exports = { mode, carrier, createLabel, advance, queryStatus, trackView, mock, estafeta, skydropx };
