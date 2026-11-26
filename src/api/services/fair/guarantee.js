// source: reference/fair-core/packages/fair-core/src/guarantee.ts（程序化转译，逻辑未改）
// 保底机制（J68）：max(0, round(openCount × floorUsd − accumulatedUsd, 2))。

function round2(v) {
  return Number(v.toFixed(2));
}

function guaranteeCredit(openCount, floorUsd, accumulatedUsd) {
  if (
    typeof openCount !== 'number' || Number.isNaN(openCount) || openCount < 0 ||
    typeof floorUsd !== 'number' || Number.isNaN(floorUsd) || floorUsd < 0 ||
    typeof accumulatedUsd !== 'number' || Number.isNaN(accumulatedUsd) || accumulatedUsd < 0
  ) {
    throw Object.assign(new Error('ERR_GUARANTEE_INPUT: los parámetros deben ser no negativos'), {
      code: 'ERR_GUARANTEE_INPUT',
    });
  }
  return round2(Math.max(0, openCount * floorUsd - accumulatedUsd));
}

function guaranteedFloor(openCount, floorUsd) {
  return round2(openCount * floorUsd);
}

module.exports = { guaranteeCredit, guaranteedFloor };
