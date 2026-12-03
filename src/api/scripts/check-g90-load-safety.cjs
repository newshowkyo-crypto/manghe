// LOOP-R R15：G-90 加载期陷阱全量同族终查——soft 模式 require 探针扫全部测试文件。
// 判据：无 MX_DB_PATH + V6_DB_PATH_SOFT_FAIL=1 时 require 测试文件，凡抛 ERR_NO_DB_PATH
// 即「加载期直通 lib/db」敏感文件（分片 runner 哑路径兜底后不影响全量，但裸跑单文件会红）。
delete process.env.MX_DB_PATH;
delete process.env.DB_PATH;
process.env.V6_DB_PATH_SOFT_FAIL = '1';
process.env.JWT_SECRET = 'probe-secret-16+;';
const fs = require('fs');
const files = fs.readdirSync('tests').filter((f) => f.endsWith('.test.js'));
const bad = [];
for (const f of files) {
  try { require('./tests/' + f); } catch (e) { if (e.code === 'ERR_NO_DB_PATH') bad.push(f); }
}
console.log('G-90 加载期敏感文件数:', bad.length);
if (bad.length) console.log(bad.join('\n'));
else console.log('（零敏感文件——全量同族清洁）');
process.exit(bad.length ? 1 : 0);
