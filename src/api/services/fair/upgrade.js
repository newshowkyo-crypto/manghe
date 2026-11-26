// source: reference/fair-core/packages/fair-core/src/upgrade.ts（转译 TS→CommonJS，逻辑未改）
// Upgrade 升值内核：chance = min(0.9 * stake / target, 0.85)，target 下限 1.05×stake，
// 结果由 computeTicket 确定性判定（win = ticket <= floor(chance*1e8)）。
// 转译后以 upgrade.spec 冻结语义验证（tests/upgrade.test.js）。

const { computeTicket } = require('./roll');

const HOUSE_FACTOR = 0.9;
const CHANCE_CAP = 0.85;
const TARGET_FLOOR_FACTOR = 1.05;
const TICKET_SPACE_MAX = 100000000;

function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

function upgradeChance(stakeUsd, targetUsd, mult = HOUSE_FACTOR, cap = CHANCE_CAP) {
  return Math.min((mult * stakeUsd) / targetUsd, cap);
}

function runUpgrade(input) {
  if (!(input.stakeUsd > 0)) {
    throw codedError('ERR_BAD_STAKE', `ERR_BAD_STAKE: stakeUsd ${input.stakeUsd} debe ser mayor a 0`);
  }
  if (!(input.targetUsd > 0)) {
    throw codedError('ERR_BAD_TARGET', `ERR_BAD_TARGET: targetUsd ${input.targetUsd} debe ser mayor a 0`);
  }
  if (input.targetUsd < input.stakeUsd * TARGET_FLOOR_FACTOR) {
    throw codedError('ERR_TARGET_TOO_LOW', `ERR_TARGET_TOO_LOW: targetUsd ${input.targetUsd} debe ser >= stakeUsd * ${TARGET_FLOOR_FACTOR}`);
  }
  const mult = input.mult ?? HOUSE_FACTOR;
  const cap = input.cap ?? CHANCE_CAP;
  if (!(mult > 0) || !(cap > 0) || cap > 1 || mult > 1) {
    throw codedError('ERR_BAD_UPGRADE_PARAMS', `ERR_BAD_UPGRADE_PARAMS: mult/cap deben estar en (0,1]; recibido mult=${mult} cap=${cap}`);
  }
  const chance = upgradeChance(input.stakeUsd, input.targetUsd, mult, cap);
  const winBound = Math.floor(chance * TICKET_SPACE_MAX);
  const ticket = computeTicket({ serverSeed: input.serverSeed, clientSeed: input.clientSeed, nonce: input.nonce });
  return { chance, winBound, ticket, win: ticket <= winBound };
}

module.exports = { upgradeChance, runUpgrade };
