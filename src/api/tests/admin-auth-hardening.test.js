/**
 * LOOP-K N49 回归网之一：权限点（G-82）
 * PERMISSION_CATALOG 与全量后台路由的具名资源绑定——非通配管理员按目录授权即能用；
 * 未登录 401；只持同资源其它动作 403；写接口成功写审计。
 * 43+ 条路由清单写在本文件常量，逐条真实 HTTP。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n49-auth-'));
process.env.JWT_SECRET = 'n49-auth-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const { PERMISSION_CATALOG } = require('../middleware/admin-auth');

// 路由清单（方法、路径、资源、动作）——与各 admin-*.js 的绑定一一对应
const ROUTES = [
  // admin-mx（具名绑定）
  ['GET', '/admin/mxpsp/channels/list', 'mx_channel', 'list'],
  ['POST', '/admin/mxpsp/channels/update', 'mx_channel', 'update'],
  ['GET', '/admin/mx/service_config', 'service_config', 'list'],
  ['POST', '/admin/mx/service_config', 'service_config', 'update'],
  ['GET', '/admin/mx/self_exclusion/list', 'self_exclusion', 'list'],
  ['GET', '/admin/recycle/rates/list', 'recycle_rate', 'list'],
  ['POST', '/admin/recycle/rates/update', 'recycle_rate', 'update'],
  ['POST', '/admin/recycle/rates/refresh', 'recycle_rate', 'update'],
  ['GET', '/admin/fair/audit', 'boxmeta', 'list'],
  ['GET', '/admin/region/config', 'region_config', 'list'],
  ['POST', '/admin/region/config', 'region_config', 'update'],
  ['GET', '/admin/settings/shipping', 'shipping_setting', 'list'],
  ['POST', '/admin/settings/shipping', 'shipping_setting', 'update'],
  ['GET', '/admin/settings/cashout', 'cashout_setting', 'list'],
  ['POST', '/admin/settings/cashout', 'cashout_setting', 'update'],
  ['GET', '/admin/settings/banner_ratio', 'banner_setting', 'list'],
  ['POST', '/admin/settings/banner_ratio', 'banner_setting', 'update'],
  ['GET', '/admin/stats/daily', 'dashboard', 'list'],
  ['GET', '/admin/boxes_lite', 'boxmeta', 'list'],
  ['GET', '/admin/boxmeta/8301', 'boxmeta', 'list'],
  ['POST', '/admin/boxmeta/8301', 'boxmeta', 'update'],
  ['GET', '/admin/banners', 'banner', 'list'],
  ['POST', '/admin/banners', 'banner', 'update'],
  ['POST', '/admin/cashout/CX1/approved', 'cashout', 'update'],
  ['GET', '/admin/cashout/queue', 'cashout', 'list'],
  ['POST', '/admin/digital_codes/import', 'digital_code', 'update'],
  ['GET', '/admin/digital_codes/stock', 'digital_code', 'list'],
  ['POST', '/admin/wallet_grant', 'wallet_grant', 'create'],
  ['GET', '/admin/wallet_grant/limits', 'wallet_grant', 'list'],
  ['POST', '/admin/wallet_grant/limits', 'wallet_grant', 'update'],
  ['GET', '/admin/wallet_grant/logs', 'wallet_grant', 'list'],
  ['GET', '/admin/shipping/queue', 'mx_shipping', 'list'],
  ['GET', '/admin/shipping/detail?shipping_id=x', 'mx_shipping', 'detail'],
  ['POST', '/admin/shipping/SX1/incident', 'mx_shipping', 'update'],
  ['GET', '/admin/kyc/queue', 'mx_kyc', 'list'],
  ['GET', '/admin/kyc/detail?member_id=1', 'mx_kyc', 'detail'],
  ['POST', '/admin/kyc/1/review', 'mx_kyc', 'update'],
  ['GET', '/admin/uif/thresholds', 'mx_uif_report', 'list'],
  ['POST', '/admin/uif/thresholds', 'mx_uif_report', 'update'],
  ['GET', '/admin/uif/export.csv', 'mx_uif_report', 'export'],
  ['GET', '/admin/opens/list', 'fair_open_record', 'list'],
  ['GET', '/admin/recycles/list', 'prize_record', 'list'],
  ['GET', '/admin/payments/list', 'mxpay_order', 'list'],
  ['GET', '/admin/wallet_ledger/list', 'mx_wallet_ledger', 'list'],
  // admin-agency / campaign / track / risk / creative
  ['GET', '/admin/agency/tree', 'agency', 'list'],
  ['GET', '/admin/agency/commissions', 'agency', 'list'],
  ['POST', '/admin/agency/commission/1/freeze', 'agency', 'update'],
  ['GET', '/admin/agency/settlement.csv', 'agency', 'export'],
  ['POST', '/admin/agency/material', 'agency', 'update'],
  ['GET', '/admin/campaign/list', 'campaign', 'list'],
  ['POST', '/admin/campaign/update', 'campaign', 'update'],
  ['GET', '/admin/campaign/report.csv', 'campaign', 'export'],
  ['GET', '/admin/track/settings', 'track', 'list'],
  ['POST', '/admin/track/settings', 'track', 'update'],
  ['GET', '/admin/track/links', 'track', 'list'],
  ['POST', '/admin/track/links', 'track', 'update'],
  ['POST', '/admin/track/links/longurl', 'track', 'update'],
  ['GET', '/admin/track/kol', 'track', 'list'],
  ['POST', '/admin/track/kol', 'track', 'update'],
  ['GET', '/admin/track/reports', 'track', 'list'],
  ['GET', '/admin/track/reports.csv', 'track', 'export'],
  ['GET', '/admin/risk/rules', 'risk_rule', 'list'],
  ['POST', '/admin/risk/rules', 'risk_rule', 'update'],
  ['GET', '/admin/risk/alerts', 'risk_rule', 'list'],
  ['POST', '/admin/agency/unlock-due', 'risk_rule', 'update'],
  ['GET', '/admin/creative/sizes', 'creative', 'list'],
  ['POST', '/admin/creative/generate', 'creative', 'update'],
  // admin.js
  ['GET', '/admin/dashboard/stats', 'dashboard', 'list'],
  ['GET', '/admin/statistics/overall', 'statistics_overall', 'list'],
  ['GET', '/admin/statistics/user_game_summary', 'statistics_user_game_summary', 'list'],
  ['GET', '/admin/member_tag/dashboard', 'member_tag', 'list'],
  ['GET', '/admin/RiskAlert/dashboard', 'risk_alert', 'list'],
  ['GET', '/admin/complaint/list', 'complaint', 'list'],
  ['POST', '/admin/complaint/process', 'complaint', 'update'],
  ['GET', '/admin/complaint/config', 'complaint_reason', 'list'],
  ['POST', '/admin/complaint/config', 'complaint_reason', 'update'],
  ['GET', '/admin/data_clean/list', 'data_clean', 'list'],
  ['POST', '/admin/data_clean/execute', 'data_clean', 'update'],
  ['GET', '/admin/auth/permissions/1', 'auth_group', 'detail'],
  ['POST', '/admin/auth/permissions', 'auth_group', 'update'],
  ['GET', '/admin/auth/permissions', 'auth_group', 'list'],
  ['GET', '/admin/auth/catalog', 'auth_group', 'list'],
  ['GET', '/admin/config/website', 'config_website', 'list'],
  ['GET', '/admin/config/overseas', 'config_overseas', 'list'],
  ['GET', '/admin/config/security_protect', 'security_protect_settings', 'list'],
  ['POST', '/admin/config/website', 'config_website', 'update'],
  ['POST', '/admin/config/overseas', 'config_overseas', 'update'],
  ['POST', '/admin/config/security_protect', 'security_protect_settings', 'update'],
];

let handle = null;
let SUPER = null;

test('N49 支架：起应用、造资源数据', async () => {
  handle = await startApp({ dbPath: path.join(TMP, 'main.db') });
  const db = handle.db;
  SUPER = signAdmin(1, process.env.JWT_SECRET);
  db.prepare("INSERT INTO blind_box (id, name, price, status, extra_config) VALUES (8301, 'Caja N49', 299, 1, '{\"mx\":{\"price_cents\":29900}}')").run();
  db.prepare("INSERT INTO digital_code (goods_id, vendor, code, status) VALUES (1, 'vN49', 'N49-A', 'available')").run().void || db.prepare("INSERT OR IGNORE INTO digital_code (goods_id, vendor, code, status) VALUES (1, 'vN49', 'N49-A', 'available')").run();
  db.prepare("INSERT OR IGNORE INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, created_at, updated_at) VALUES ('CX-N49', 9001, 25000, 1500, '002180000000000009', 'Titular', 'review', datetime('now'), datetime('now'))").run();
});

test('N49 权限点逐条：未登录 401；恰持该权限放行；只持同资源其它动作 403', async () => {
  const base = handle.url;
  const db = handle.db;
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require(path.join(API_DIR(), 'lib/session-state'));
  function API_DIR() { return path.resolve(__dirname, '..'); }
  const mk = (rules) => {
    db.prepare("INSERT INTO auth_group (name, rules, status) VALUES (?, ?, 1)").run('g' + Math.random(), JSON.stringify(rules));
    const gid = db.prepare('SELECT id FROM auth_group ORDER BY id DESC LIMIT 1').get().id;
    db.prepare('INSERT INTO admin (username, password, group_id, status) VALUES (?, ?, ?, 1)').run('a' + Math.random(), 'x', gid);
    const aid = db.prepare('SELECT id FROM admin ORDER BY id DESC LIMIT 1').get().id;
    const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(aid);
    return jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
  };
  let passCount = 0;
  let denyCount = 0;
  const failures = [];
  for (const [method, p, resource, action] of ROUTES) {
    if (!PERMISSION_CATALOG[resource + '.' + action]) { failures.push('catalog 缺 ' + resource + '.' + action); continue; }
    // 未登录 401
    const anon = await request(method, base + p, { body: method === 'POST' ? {} : undefined });
    if (anon.status !== 401) failures.push(`${method} ${p} 匿名=${anon.status} 期望 401`);
    // 恰持该权限 → 非 403（业务码可能 4xx/5xx，但权限层放行）
    const exact = mk([resource + '.' + action]);
    const rOk = await request(method, base + p, { token: exact, body: method === 'POST' ? {} : undefined });
    if (rOk.status === 403) failures.push(`${method} ${p} 恰持 ${resource}.${action} 仍 403（${JSON.stringify(rOk.body).slice(0, 80)}）`);
    else passCount++;
    // 只持同资源其它动作 → 403
    const allActions = Object.keys(PERMISSION_CATALOG).filter((k) => k.startsWith(resource + '.') && k !== resource + '.' + action);
    if (allActions.length) {
      const other = mk([allActions[0]]);
      const rDeny = await request(method, base + p, { token: other, body: method === 'POST' ? {} : undefined });
      if (rDeny.status === 403) denyCount++;
      else failures.push(`${method} ${p} 只持 ${allActions[0]} 竟放行（${rDeny.status}）`);
    }
  }
  assert.deepStrictEqual(failures, [], `权限点扫描失败 ${failures.length} 条（放行 ${passCount}、拒绝 ${denyCount}）: ` + failures.slice(0, 10).join(' | '));
});

test('N49 权限管理页数据源：auth/catalog 下发目录且节点为点号标识', async () => {
  const base = handle.url;
  const r = await request('GET', base + '/admin/auth/catalog', { token: SUPER });
  assert.strictEqual(r.body.code, 200);
  const catalog = r.body.data.catalog;
  assert.ok(catalog['cashout.list'] && catalog['cashout.update'], '含出金两权限点');
  for (const k of Object.keys(catalog)) assert.ok(!k.includes(':'), '无冒号标识: ' + k);
});

test('N49 CSV 导出留审计（res.send 分支）', async () => {
  const base = handle.url;
  const db = handle.db;
  const jwt = require('jsonwebtoken');
  const { fingerprint } = require('../lib/session-state');
  db.prepare("INSERT INTO auth_group (name, rules, status) VALUES ('exp', '[\"agency.export\"]', 1)").run();
  const gid = db.prepare('SELECT id FROM auth_group ORDER BY id DESC LIMIT 1').get().id;
  db.prepare('INSERT INTO admin (username, password, group_id, status) VALUES (?, ?, ?, 1)').run('exporter', 'x', gid);
  const a = db.prepare('SELECT * FROM admin ORDER BY id DESC LIMIT 1').get();
  const tok = jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: fingerprint('admin', a, process.env.JWT_SECRET) }, process.env.JWT_SECRET, { expiresIn: '2h' });
  const a0 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  const csv = await request('GET', base + '/admin/agency/settlement.csv', { token: tok });
  assert.strictEqual(csv.status, 200);
  assert.ok(csv.text.includes('ledger_id'), 'CSV 内容送达');
  const a1 = db.prepare('SELECT COUNT(*) c FROM admin_audit_log').get().c;
  assert.ok(a1 > a0, 'res.send 的导出留审计行（修复前 0 行）');
});

test('N49 收尾', async () => { await stopApp(handle); });
