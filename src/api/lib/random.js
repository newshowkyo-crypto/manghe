/**
 * 安全随机数工具
 *
 * R22-P2-01: 开箱、爬塔、福利池、对对碰等玩法的随机结果直接决定用户资产，
 * 原实现使用 Math.random（非密码学安全、可被统计推断/预测）。
 * 统一改用 crypto.randomInt / randomBytes，保证不可预测性。
 *
 * 注意：这不改变概率分布，只替换随机源。概率仍由 snapshot 的 rate 配置决定。
 */
const crypto = require('crypto');

/**
 * 返回 [0, 1) 区间的密码学安全浮点数。
 * 实现方式：取 53 位随机整数除以 2^53，避免 Math.random 的可预测性。
 */
const TWO_53 = 9007199254740992; // 2^53，Number 能精确表示的整数上限

function randomFloat() {
  // 用 randomBytes 拼 53 位随机整数，避免 randomInt 的 max 上限（2^48）限制。
  const buf = crypto.randomBytes(8);
  const high = buf.readUInt32BE(0) >>> 6; // 26 位：0 .. 2^26-1
  const low = buf.readUInt32BE(4);        // 32 位：0 .. 2^32-1
  // 合成 58 位后取模折叠到 53 位以内，保持均匀性
  const value = (high * 4294967296 + low) % TWO_53;
  return value / TWO_53; // [0, 1)
}

/**
 * 从 [0, bound) 中均匀取一个整数。bound <= 2^48 时安全。
 */
function randomBelow(bound) {
  if (!Number.isInteger(bound) || bound <= 0) {
    throw new Error('INVALID_RANDOM_BOUND');
  }
  return crypto.randomInt(0, bound);
}

/**
 * 按权重数组挑一个下标。weights 为数值数组，返回命中下标。
 * 用于替代 `Math.random() * total` 的写法。
 */
function weightedIndex(weights) {
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new Error('EMPTY_WEIGHTS');
  }
  const total = weights.reduce((sum, w) => sum + (Number.isFinite(w) && w > 0 ? w : 0), 0);
  if (total <= 0) throw new Error('NON_POSITIVE_TOTAL_WEIGHT');

  let r = randomFloat() * total;
  for (let i = 0; i < weights.length; i++) {
    const w = Number.isFinite(weights[i]) && weights[i] > 0 ? weights[i] : 0;
    if (r < w) return i;
    r -= w;
  }
  // 浮点边界兜底：返回最后一个有效下标
  for (let i = weights.length - 1; i >= 0; i--) {
    if (Number.isFinite(weights[i]) && weights[i] > 0) return i;
  }
  return 0;
}

/**
 * 生成随机 token 片段（用于单号后缀等场景）。
 */
function randomToken(length = 8) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

module.exports = {
  randomFloat,
  randomBelow,
  weightedIndex,
  randomToken,
};
