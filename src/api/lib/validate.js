/**
 * 统一输入校验器
 *
 * P0-01: buy_count 只允许正整数，拒绝负数、0、小数、NaN、Infinity、字符串、数组、对象
 */

const MAX_BUY_COUNT = 50; // 最大批量

/**
 * 校验正整数（严格模式）
 * @param {*} value - 输入值
 * @param {number} max - 最大值（默认 MAX_BUY_COUNT）
 * @returns {{ valid: boolean, value?: number, error?: string }}
 */
function positiveInteger(value, max = MAX_BUY_COUNT) {
  // 拒绝 null / undefined / 空字符串 / 布尔
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return { valid: false, error: 'INVALID_TYPE' };
  }
  // 拒绝数组 / 对象
  if (typeof value === 'object') {
    return { valid: false, error: 'INVALID_TYPE' };
  }
  // 拒绝字符串（即使看起来像数字）
  if (typeof value === 'string') {
    return { valid: false, error: 'INVALID_TYPE' };
  }
  // 必须是 number 类型
  if (typeof value !== 'number') {
    return { valid: false, error: 'INVALID_TYPE' };
  }
  // 拒绝 NaN / Infinity / -Infinity
  if (!Number.isFinite(value)) {
    return { valid: false, error: 'INVALID_NUMBER' };
  }
  // 拒绝小数
  if (!Number.isInteger(value)) {
    return { valid: false, error: 'INVALID_INTEGER' };
  }
  // 拒绝负数 / 0
  if (value <= 0) {
    return { valid: false, error: 'INVALID_RANGE' };
  }
  // 拒绝超过最大值
  if (value > max) {
    return { valid: false, error: 'EXCEED_MAX', max };
  }
  return { valid: true, value };
}

/**
 * 校验 ID（正整数，无上限）
 */
function id(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    return { valid: false, error: 'INVALID_ID' };
  }
  return { valid: true, value };
}

/**
 * 校验 request_id（非空字符串，长度限制）
 */
function requestId(value) {
  if (typeof value !== 'string' || value.trim() === '' || value.length > 128) {
    return { valid: false, error: 'INVALID_REQUEST_ID' };
  }
  return { valid: true, value: value.trim() };
}

module.exports = { positiveInteger, id, requestId, MAX_BUY_COUNT };
