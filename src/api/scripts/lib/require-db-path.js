/**
 * G-90 库路径守卫（N52 共用模块）
 *
 * 脚本直接用 better-sqlite3 打开库（不经 lib/db.js 的 getDB）时，在打开任何库文件之前调用：
 *   const dbPath = require('./require-db-path')();        // 读 MX_DB_PATH（可回落 DB_PATH）
 *   const dbPath = require('./require-db-path')('DB_PATH'); // 只读指定变量
 * 未显式指定时打印带变量名的提示并退出——不设任何默认库路径。
 * L01：退出码统一为 90（与 lib/db.js 的结构化拒绝、db-tripwire 的拦截同一约定——
 * 「不带库路径的运行」在任何打开动作之前以 90 结束，可判定）。
 */
const path = require('path');

module.exports = function requireDbPath(varName) {
  const names = varName ? [varName] : ['MX_DB_PATH', 'DB_PATH'];
  const raw = names.map((n) => process.env[n]).find((v) => !!v);
  if (!raw) {
    console.error(`未指定 ${names.join('/')}：拒绝运行（G-90——本脚本不设默认库路径，防止误碰受保护的库）`);
    process.exit(90);
  }
  if (path.isAbsolute(raw)) return raw;
  // 相对路径按项目根（src/api 的上两级）解析，与 lib/db.js 一致
  return path.resolve(__dirname, '../../../', raw);
};
