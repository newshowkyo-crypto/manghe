// N27 词法夹具 log：console/logger/log 调用的字符串参数不报（含多行与模板）
console.log('中文日志'); // 不报
logger.warn('中文警告', x); // 不报
log.info(`中文模板 ${y}`); // 不报
console.error('a',
  '中文多行'); // 不报
const s = '中文'; // 应报
console.log('中文', err); // 不报
