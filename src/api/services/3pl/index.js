// 3PL Provider 抽象（L06；D-J1 生产禁 mock 面单）
// TPL_MODE=mock（缺省）| estafeta；mock 态生产拒绝（逃生门仅预发）；estafeta 态须 ESTAFETA_KEY
// 接口形状与 3pl-mock 保持一致：createLabel(carrier) / advance(status) / trackView(row)
// 真实态 createLabel/trackView 为 async（路由内 await；mock 同步返回值 await 兼容）
const mock = require('./mock');
const estafeta = require('./estafeta');
const { isProd, mockAllowedInProd } = require('../../lib/mock-guard');

function mode() {
  return process.env.TPL_MODE === 'estafeta' ? 'estafeta' : 'mock';
}

function assertUsable(name) {
  if (mode() === 'estafeta') {
    if (!estafeta.ready()) {
      const e = new Error('ERR_3PL_NOT_READY: TPL_MODE=estafeta 但 ESTAFETA_KEY 未配置');
      e.code = 'ERR_3PL_NOT_READY';
      e.businessCode = 503;
      throw e;
    }
    return;
  }
  if (isProd() && !mockAllowedInProd()) {
    const e = new Error(`ERR_MOCK_IN_PROD: ${name} 在生产环境不可用（模拟面单/假轨迹）；配置 TPL_MODE=estafeta 的真实 Provider 或 ALLOW_MOCK_IN_PROD=1（仅预发）`);
    e.code = 'ERR_MOCK_IN_PROD';
    e.businessCode = 503;
    throw e;
  }
}

async function createLabel(carrier) {
  assertUsable('3pl');
  return mode() === 'estafeta' ? estafeta.createLabel(carrier) : mock.createLabel(carrier);
}

/** estafeta 态本地不推步（webhook 联调期替换）；mock 态保持每查询 +1 步 */
function advance(status) {
  return mode() === 'estafeta' ? estafeta.advance(status) : mock.advance(status);
}

async function trackView(row) {
  assertUsable('3pl');
  return mode() === 'estafeta' ? estafeta.trackView(row) : mock.trackView(row);
}

module.exports = { mode, createLabel, advance, trackView, mock, estafeta };
