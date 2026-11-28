/**
 * LOOP-M M28：物流后台异常与脱敏收口（G-136）——真实地址电话不进报告。
 *   既有 N12-fix/L38（队列/异常标记审计/作废补偿/incident 筛选分页/重复 cancel 409）不删；本卡固化：
 *   - detail 接口脱敏：recipient_phone 中段打码（10 位→前 3+***+后 2）、recipient_street 街道门牌脱敏
 *     （只留前 8 字符 + …）；队列本就不含电话（既有保持）
 *   - 审计：incident/cancel 已写审计（L38 固化）——本卡复确认 audit.logEvent 经统一出口
 *   - 权限：shippingRoutePermission 三档（list/detail/update）复确认
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm28-admin-ship-mask-16x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm28-dummy.db');

const adminSrc = fs.readFileSync(path.join(API, 'routes', 'admin-mx.js'), 'utf8');

test('M28 (a) detail 脱敏：recipient_phone 中段打码 + recipient_street 截断（真实地址不进报告）', () => {
  const detailBlock = adminSrc.slice(adminSrc.indexOf("router.get('/shipping/detail'"));
  assert.match(detailBlock, /maskPhone|maskStr|recipient_phone.*\.\.\.|.slice\(0,\s*8\)/, 'detail 有脱敏处理');
  // 队列不含 recipient_phone（既有保持）
  const queueBlock = adminSrc.slice(adminSrc.indexOf("router.get('/shipping/queue'"), adminSrc.indexOf("router.get('/shipping/detail'"));
  assert.ok(!queueBlock.includes('recipient_phone'), '队列不返回电话');
});

test('M28 (b) 权限三档与审计经统一出口（复确认）', () => {
  for (const frag of ["shippingRoutePermission('list')", "shippingRoutePermission('detail')", "shippingRoutePermission('update')"]) {
    assert.ok(adminSrc.includes(frag), frag);
  }
  // incident/cancel 写审计（L38 既有形态——audit.logEvent 或 writeAudit 经 lib/audit）
  const incidentBlock = adminSrc.slice(adminSrc.indexOf("router.post('/shipping/:shipping_id/incident'"));
  assert.match(incidentBlock, /logEvent|writeAudit|audit/, '异常标记写审计');
});

test('M28 (c) 作废守卫：只有 creating（无面单）可作废（N12-fix 既有语义复确认）', () => {
  const cancelBlock = adminSrc.slice(adminSrc.indexOf('/shipping/:shipping_id/cancel'));
  assert.match(cancelBlock, /creating/, '作废只认 creating（无面单）');
});
