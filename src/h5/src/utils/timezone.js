/**
 * 时区工具模块
 * 处理UTC时间、时区转换、跨日、夏令时等
 */

// IANA时区列表（常用）
const IANA_TIMEZONES = [
  'Asia/Shanghai',   // 中国
  'Asia/Tokyo',      // 日本
  'Asia/Seoul',      // 韩国
  'Asia/Singapore',  // 新加坡
  'America/New_York',// 美国东部
  'America/Los_Angeles', // 美国西部
  'Europe/London',   // 英国
  'Europe/Paris',    // 法国
  'Europe/Berlin',   // 德国
  'America/Sao_Paulo', // 巴西
  'UTC'              // UTC
];

// 时区偏移映射（标准时间）
const TIMEZONE_OFFSETS = {
  'Asia/Shanghai': 8,
  'Asia/Tokyo': 9,
  'Asia/Seoul': 9,
  'Asia/Singapore': 8,
  'America/New_York': -5,
  'America/Los_Angeles': -8,
  'Europe/London': 0,
  'Europe/Paris': 1,
  'Europe/Berlin': 1,
  'America/Sao_Paulo': -3,
  'UTC': 0
};

/**
 * 获取当前UTC时间
 * @returns {Date} UTC时间
 */
function getUTCNow() {
  return new Date();
}

/**
 * 将UTC时间转换为指定时区时间
 * @param {Date|string} utcTime - UTC时间
 * @param {string} timezone - IANA时区
 * @returns {Date} 转换后的时间
 */
function convertToTimezone(utcTime, timezone = 'Asia/Shanghai') {
  const date = typeof utcTime === 'string' ? new Date(utcTime) : utcTime;
  const offset = TIMEZONE_OFFSETS[timezone] ?? 8;
  const utc = date.getTime() + date.getTimezoneOffset() * 60000;
  return new Date(utc + offset * 3600000);
}

/**
 * 将本地时间转换为UTC时间
 * @param {Date|string} localTime - 本地时间
 * @param {string} timezone - IANA时区
 * @returns {Date} UTC时间
 */
function convertToUTC(localTime, timezone = 'Asia/Shanghai') {
  const date = typeof localTime === 'string' ? new Date(localTime) : localTime;
  const offset = TIMEZONE_OFFSETS[timezone] ?? 8;
  const utc = date.getTime() - offset * 3600000;
  return new Date(utc);
}

/**
 * 检查是否夏令时（简化版，实际应使用Intl API）
 * @param {Date} date - 日期
 * @param {string} timezone - IANA时区
 * @returns {boolean}
 */
function isDST(date, timezone) {
  // 简化处理：欧美国家3-11月为夏令时
  if (timezone.startsWith('America/') || timezone.startsWith('Europe/')) {
    const month = date.getMonth() + 1;
    return month >= 3 && month <= 11;
  }
  return false;
}

/**
 * 获取站点活动日切时间
 * @param {string} timezone - IANA时区
 * @returns {Object} 日切时间配置
 */
function getDayBoundary(timezone = 'Asia/Shanghai') {
  return {
    start: '00:00:00',
    end: '23:59:59',
    resetHour: 0,
    timezone: timezone
  };
}

/**
 * 格式化日期时间
 * @param {Date} date - 日期
 * @param {string} timezone - IANA时区
 * @param {string} format - 格式
 * @returns {string} 格式化后的字符串
 */
function formatDateTime(date, timezone = 'Asia/Shanghai', format = 'YYYY-MM-DD HH:mm:ss') {
  const localDate = convertToTimezone(date, timezone);
  const year = localDate.getFullYear();
  const month = String(localDate.getMonth() + 1).padStart(2, '0');
  const day = String(localDate.getDate()).padStart(2, '0');
  const hour = String(localDate.getHours()).padStart(2, '0');
  const minute = String(localDate.getMinutes()).padStart(2, '0');
  const second = String(localDate.getSeconds()).padStart(2, '0');
  
  return format
    .replace('YYYY', year)
    .replace('MM', month)
    .replace('DD', day)
    .replace('HH', hour)
    .replace('mm', minute)
    .replace('ss', second);
}

/**
 * 获取UTC ISO字符串
 * @param {Date} date - 日期
 * @returns {string} ISO字符串
 */
function toUTCISOString(date = new Date()) {
  return date.toISOString();
}

/**
 * 获取时区偏移（分钟）
 * @param {string} timezone - IANA时区
 * @returns {number} 偏移分钟数
 */
function getTimezoneOffset(timezone = 'Asia/Shanghai') {
  const offset = TIMEZONE_OFFSETS[timezone] ?? 8;
  return offset * 60;
}

export {
  IANA_TIMEZONES,
  TIMEZONE_OFFSETS,
  getUTCNow,
  convertToTimezone,
  convertToUTC,
  isDST,
  getDayBoundary,
  formatDateTime,
  toUTCISOString,
  getTimezoneOffset
};
