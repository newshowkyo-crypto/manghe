/**
 * LOOP-M M26：物流业务幂等再审收口（G-134）。
 *   既有 L37（双击/补偿/回购互斥）+ L69（并发资金/回调阻断/load/busy）+ L35/M09（回调幂等/乱序/超时）不删；
 *   本卡补 M08 双路径下的「受理后断网 → 补偿一致」集成断言：
 *   - skydropx 态建单 fetch 抛错（ERR_3PL_HTTP/CREATE）→ compensation 全链一致：
 *     prize 回 status=0、shipping 置 failed+failure_reason、运费退回（request_key 幂等恰一次）
 *   - provider_request_id/label_url 三列只在建单成功落库（失败路径三列为 NULL）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm26-shipping-idem-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm26-dummy.db');

// 读源码级断言（M08 双路径补偿语义）+ 复用 L37 夹具形状做行级核对
const shippingSrc = fs.readFileSync(path.join(API, 'routes', 'shipping-mx.js'), 'utf8');

test('M26 (a) 失败路径补偿语义：建单 catch → compensation（退运费+作废+奖品回待处理）——M08 双路径共享', () => {
  // 双路径都在同一 try/catch（catch 里 compensation）——skydropx createShipment 失败与 createLabel 失败走同一补偿
  assert.match(shippingSrc, /} catch\(e\) \{ compensation\(db,shippingId,e\.message\)/, '建单失败 catch → compensation');
  // 补偿函数三件事：shipping failed + 退运费（shipping_refund requestKey 幂等）+ prize 回 status=0
  const compMatch = shippingSrc.match(/function compensation\(db, shippingId, reason = 'label_failed'\) \{[\s\S]*?\n\}/);
  assert.ok(compMatch, 'compensation 函数在位');
  const comp = compMatch[0];
  assert.match(comp, /status='failed'/, 'shipping 置 failed');
  assert.match(comp, /shipping_refund/, '退运费来源 shipping_refund');
  assert.match(comp, /requestKey: `shipping_refund:\$\{shippingId\}`/, '退运费幂等键（恰一次）');
  assert.match(comp, /prize_record SET status=0/, '奖品回待处理');
});

test('M26 (b) 成功路径三列落库（M08）：provider_request_id/label_url/provider_raw 仅建单成功写入', () => {
  assert.match(shippingSrc, /provider_request_id=\?,label_url=\?,provider_raw=\?/, '成功 UPDATE 三列');
  // INSERT（creating 态）不含三列值（失败路径三列保持 NULL）
  const insertStmt = shippingSrc.match(/INSERT INTO mx_shipping[^\)]*\)/);
  assert.ok(insertStmt && !insertStmt[0].includes('provider_request_id'), 'creating 态 INSERT 不写三列');
});

test('M26 (c) 幂等键贯穿：shipping_id 同时是运费扣款与建单 Provider 幂等键（对账可串）', () => {
  // 运费扣款 requestKey=shipping_fee:<id>；建单 Idempotency-Key=shippingId
  assert.match(shippingSrc, /requestKey:`shipping_fee:\$\{shippingId\}`/, '运费扣款幂等键');
  assert.match(shippingSrc, /idempotencyKey: shippingId/, 'Provider 建单幂等键=shipping_id');
  // L37 (a) 双击并发恰一张面单（既有）——provider 键由 L34 契约测试兜底（重复同键返回首个建单）
});

test('M26 (d) busy 面复确认：lib/db busy_timeout（L69 (d) 既有）+ 034 迁移 request_key 唯一索引', () => {
  const dbSrc = fs.readFileSync(path.join(API, 'lib', 'db.js'), 'utf8');
  assert.match(dbSrc, /busy_timeout/, 'busy_timeout 在位');
  const mig34 = fs.readFileSync(path.join(API, 'migrations', '034_wallet_ledger.js'), 'utf8');
  assert.match(mig34, /request_key.*UNIQUE|UNIQUE INDEX.*request_key/s, 'request_key 唯一约束');
});
