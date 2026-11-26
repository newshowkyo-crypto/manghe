// source: reference/fair-core/packages/fair-core/src/rtp.ts（程序化转译，逻辑未改）
// RTP（J69）：Σ(p_i × value) / price；price <= 0 throw ERR_RTP_INPUT。round 4 位。

function round4(v) {
  return Number(v.toFixed(4));
}

function computeRtp(items, priceUsd) {
  if (typeof priceUsd !== 'number' || Number.isNaN(priceUsd) || priceUsd <= 0) {
    throw Object.assign(new Error('ERR_RTP_INPUT: price debe ser un número positivo'), {
      code: 'ERR_RTP_INPUT',
    });
  }
  const totalWeight = items.reduce((sum, i) => sum + i.weight, 0);
  if (totalWeight <= 0) {
    throw Object.assign(new Error('ERR_RTP_INPUT: la suma de weights debe ser positiva'), {
      code: 'ERR_RTP_INPUT',
    });
  }
  const ev = items.reduce((sum, i) => sum + (i.weight / totalWeight) * i.valueUsd, 0);
  return round4(ev / priceUsd);
}

// reel 动画目标偏移（纯函数；winIndex − 中央格 index）× 格宽
function reelOffset(winIndex, cellWidth, total) {
  return (winIndex - Math.floor(total / 2)) * cellWidth;
}

module.exports = { computeRtp, reelOffset };
