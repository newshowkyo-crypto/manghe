// source: reference/fair-core/packages/fair-core/src/loot-table.ts（程序化转译，逻辑未改）
// loot_table 版本化：改权重/奖品即发布新 version，历史 version 只读、可检索，用于历史 opening 复验。
// 除 publishVersion 记录 createdAt 外全部为纯函数；ticket 区间基线 1..100000000 为冻结口径，不做成可配置字段。

const TICKET_SPACE_MAX = 100000000; // 冻结三项之一：ticket space = 1..1e8

const storeTables = new WeakMap();

function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

function requireValidItems(items) {
  if (items.length === 0) {
    throw codedError('ERR_EMPTY_ITEMS', 'ERR_EMPTY_ITEMS: la loot table no puede estar vacía');
  }
  for (const item of items) {
    if (!(item.weight > 0)) {
      throw codedError('ERR_BAD_WEIGHT', `ERR_BAD_WEIGHT: el weight del item ${item.id} debe ser mayor a 0`);
    }
  }
}

function createStore() {
  const tables = new Map();
  const store = {
    get(tableId, version) {
      const versions = tables.get(tableId);
      return versions?.find((t) => t.version === version);
    },
    latest(tableId) {
      const versions = tables.get(tableId);
      return versions !== undefined && versions.length > 0 ? versions[versions.length - 1] : undefined;
    },
    allVersions(tableId) {
      const versions = tables.get(tableId);
      return versions === undefined ? [] : [...versions];
    },
  };
  storeTables.set(store, tables);
  return store;
}

function publishVersion(
  store,
  tableId,
  items,
  note,
) {
  const prev = store.latest(tableId);
  const table = {
    id: tableId,
    version: prev === undefined ? 1 : prev.version + 1,
    items: items.map((item) => ({ ...item })),
    createdAt: new Date().toISOString(),
    note,
  };
  let tables = storeTables.get(store);
  if (tables === undefined) {
    tables = new Map();
    storeTables.set(store, tables);
  }
  const versions = tables.get(tableId);
  if (versions === undefined) {
    tables.set(tableId, [table]);
  } else {
    versions.push(table);
  }
  return table;
}

function computeOdds(items) {
  requireValidItems(items);
  let total = 0;
  for (const item of items) {
    total += item.weight;
  }
  const odds = {};
  let sum = 0;
  for (const item of items) {
    const p = item.weight / total;
    odds[item.id] = p;
    sum += p;
  }
  if (Math.abs(sum - 1) > 1e-6) {
    throw codedError('ERR_ODDS_SUM', `ERR_ODDS_SUM: la suma de probabilidades ${sum} se desvía de 1`);
  }
  return odds;
}

function buildRanges(items) {
  requireValidItems(items);
  let total = 0;
  for (const item of items) {
    total += item.weight;
  }
  const ranges = [];
  let cumWeight = 0;
  let prevTo = 0;
  for (let i = 0; i < items.length; i++) {
    cumWeight += items[i].weight;
    let upper = Math.floor((TICKET_SPACE_MAX * cumWeight) / total);
    if (i === items.length - 1) {
      upper = TICKET_SPACE_MAX;
    }
    const from = prevTo + 1;
    // 2026-11-10 复检疑点根修：极端权重比（如 1 : 1e8+1）会产生 from > to 的空区间，
    // 该物品静默 0 概率——weight > 0 却永不掉落属数据缺陷，直接抛错暴露。
    if (from > upper) {
      throw codedError('ERR_RANGE_EMPTY', `ERR_RANGE_EMPTY: el intervalo del item ${items[i].id} está vacío (peso demasiado extremo para el espacio de 1e8 tickets)`);
    }
    ranges.push({ itemId: items[i].id, from, to: upper });
    prevTo = upper;
  }
  return ranges;
}

function resolveTicket(
  table,
  ticket,
  resolveItem,
) {
  return resolveItem(ticket, buildRanges(table.items));
}

module.exports = { createStore, publishVersion, computeOdds, buildRanges, resolveTicket };
