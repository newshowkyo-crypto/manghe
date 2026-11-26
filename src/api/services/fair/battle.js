// source: reference/fair-core/packages/fair-core/src/battle.ts（转译 TS→CommonJS，逻辑未改）
// Battle 多模式确定性模拟内核：每个 drop 复用 computeTicket + resolveItem + buildRanges，
// 同一 (serverSeed, clientSeed, round) 恒复算同一结果；不引入任何随机源。
// 转译后以 battle.spec.ts 逐 drop 冻结向量验证零偏差（tests/battle.test.js）。

const { computeTicket, resolveItem } = require('./roll');
const { buildRanges } = require('./loot-table');

function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

function pickByTotals(totals, mode) {
  const keys = Object.keys(totals);
  if (keys.length === 0) {
    return 'TIE';
  }
  let best = keys[0];
  let bestValue = totals[keys[0]];
  let tie = false;
  for (let i = 1; i < keys.length; i++) {
    const value = totals[keys[i]];
    const better = mode === 'max' ? value > bestValue : value < bestValue;
    if (better) {
      bestValue = value;
      best = keys[i];
      tie = false;
    } else if (value === bestValue) {
      tie = true;
    }
  }
  return tie ? 'TIE' : best;
}

function simulateBattle(cfg) {
  if (cfg.players.length < 2 || cfg.players.length > 4) {
    throw codedError('ERR_PLAYERS_COUNT', `ERR_PLAYERS_COUNT: número de jugadores ${cfg.players.length} debe ser 2..4`);
  }
  if (!(cfg.rounds >= 1 && cfg.rounds <= 50)) {
    throw codedError('ERR_ROUNDS_RANGE', `ERR_ROUNDS_RANGE: rounds ${cfg.rounds} debe ser 1..50`);
  }
  const ranges = buildRanges(cfg.table.items);
  const itemsById = {};
  for (const item of cfg.table.items) {
    itemsById[item.id] = item;
  }
  const drops = [];
  const totals = {};
  for (const player of cfg.players) {
    totals[player.id] = 0;
  }
  for (let round = 1; round <= cfg.rounds; round++) {
    for (const player of cfg.players) {
      const ticket = computeTicket({ serverSeed: cfg.serverSeed, clientSeed: player.clientSeed, nonce: round });
      const itemId = resolveItem(ticket, ranges);
      const valueUsd = itemsById[itemId].valueUsd;
      drops.push({ playerId: player.id, round, ticket, itemId, valueUsd });
      totals[player.id] += valueUsd;
    }
  }
  return {
    drops,
    totals,
    standardWinner: pickByTotals(totals, 'max'),
    crazyWinner: pickByTotals(totals, 'min'),
    jackpotWinner: jackpotWinner(cfg.serverSeed, totals),
  };
}

function jackpotWinner(serverSeed, totals) {
  const keys = Object.keys(totals);
  let sum = 0;
  for (const key of keys) {
    sum += totals[key];
  }
  if (sum <= 0) {
    throw codedError('ERR_JACKPOT_EMPTY', 'ERR_JACKPOT_EMPTY: la suma de totals debe ser mayor a 0');
  }
  const jt = computeTicket({ serverSeed, clientSeed: 'jackpot', nonce: 1 });
  const r = jt / 100000000;
  let cum = 0;
  for (let i = 0; i < keys.length; i++) {
    const upper = i === keys.length - 1 ? 1 : cum + totals[keys[i]] / sum;
    if (r <= upper) {
      return keys[i];
    }
    cum = upper;
  }
  return keys[keys.length - 1];
}

module.exports = { simulateBattle, jackpotWinner };
