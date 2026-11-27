/**
 * LOOP-L L22：PSP 路由判定（config/providers.js）——路由选择的单一判定源。
 * gateway.resolvePsp 与 readiness（L24）共用此函数：同一输入必得同一路由。
 * 判定规则与 services/psp-gateway/index.js 的 resolvePsp 完全一致（实现读取同一 env；
 * 本模块只做「纯函数视角」的复判——值从 process.env 读取，保证与网关同源同值）。
 */
function resolveProviderChoice(cc) {
  // 直接委托网关实现（单一真相源；此文件存在是为 readiness/诊断提供一个与路由无副作用的取值入口，
  // 以及未来把判定扩成数据表时的落点）
  const gateway = require('../services/psp-gateway');
  return gateway.resolvePsp(cc);
}

// （导出见文件末尾）
/** L36：TPL_MODE 判定（与 services/3pl/index.js mode() 同源同值）——readiness/诊断取路由入口 */
function resolveTplChoice() {
  const threePL = require('../services/3pl');
  return threePL.mode();
}

module.exports = { resolveProviderChoice, resolveTplChoice };
