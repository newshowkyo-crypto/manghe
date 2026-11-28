/**
 * LOOP-L L68：指标、追踪和告警（G-100a）——轻量 metrics 单源。
 *   ①关键事件产生 metric：requests（总/按状态）、queue（cashout/payout 待审）、provider（调用/失败）、wallet、kyc、shipping；
 *   ②标签不含 PII（只 status/platform/endpoint 类目值——无手机号/id）；
 *   ③/metrics 端点输出文本形态（Prometheus exposition 兼容），默认关闭（METRICS_TOKEN 才暴露——不向公网裸露）；
 *   ④告警阈值模板 deploy/monitoring/alerts.yml（只提交配置模板，不提交真实监控地址——收口决策）；
 *   ⑤重复告警抑制形态（alert 里 for/duration 语义）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l68-obs-'));
process.env.MX_DB_PATH = path.join(TMP, 'obs.db');
process.env.JWT_SECRET = 'l68-obs-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const metrics = require('../observability/metrics');

test('L68 (a) 关键事件产生 metric：counter 增量/标签聚合/快照输出', () => {
  metrics.reset();
  metrics.inc('http_requests_total', { status: '200', endpoint: 'fair_list' });
  metrics.inc('http_requests_total', { status: '200', endpoint: 'fair_list' });
  metrics.inc('http_requests_total', { status: '500', endpoint: 'fair_list' });
  metrics.inc('cashout_queue_depth', { status: 'review' }, 3);
  const snap = metrics.render();
  assert.ok(snap.includes('http_requests_total{endpoint="fair_list",status="200"} 2'), '标签聚合：' + snap.split('\n').find((l) => l.includes('status="200"')));
  assert.ok(snap.includes('http_requests_total{endpoint="fair_list",status="500"} 1'));
  assert.ok(snap.includes('cashout_queue_depth{status="review"} 3'));
});

test('L68 (b) 标签不含 PII：手机号/CLABE/邮箱形状值不允许进标签', () => {
  assert.throws(() => metrics.inc('http_requests_total', { status: '5512345678' }), /PII/, '手机号形状标签拒绝');
  assert.throws(() => metrics.inc('http_requests_total', { status: '002180000000000009' }), /PII/, 'CLABE 形状标签拒绝');
});

test('L68 (c) /metrics 端点形态：默认不暴露（METRICS_TOKEN 守卫），带 token 可读且文本形态', async () => {
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use(require('../observability/metrics-router'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  // 无 token → 404（不暴露）
  const no = await fetch(base + '/metrics');
  assert.strictEqual(no.status, 404, '默认不暴露');
  // 带 token → 200 文本
  process.env.METRICS_TOKEN = 'l68-metrics-token';
  const ok = await fetch(base + '/metrics?token=l68-metrics-token');
  assert.strictEqual(ok.status, 200);
  const text = await ok.text();
  assert.ok(text.includes('http_requests_total'), ' exposition 形态');
  delete process.env.METRICS_TOKEN;
  server.close(); server.closeAllConnections && server.closeAllConnections();
});

test('L68 (d) 告警模板：deploy/monitoring/alerts.yml 存在（阈值+for 抑制），无真实监控地址（收口决策）', () => {
  const p = path.resolve(__dirname, '..', '..', '..', 'deploy', 'monitoring', 'alerts.yml'); // tests->api->src->base/deploy
  assert.ok(fs.existsSync(p), '告警模板在');
  const yml = fs.readFileSync(p, 'utf8');
  assert.ok(/p95|P95/.test(yml) && /for:/.test(yml), '阈值+for 抑制形态');
  assert.ok(!/https?:\/\/(?!localhost|127\.0\.0\.1)[^\s]*prometheus|grafana\.example\.(com|net)/i.test(yml.replace(/#[^\n]*/g, '')), '无真实监控地址（模板/占位符除外）');
});

test('L68 (e) 队列/钱包/KYC/物流指标由 DB 快照产出（metric collectors）', () => {
  db.prepare("INSERT INTO cashout (cashout_id, member_id, amount, fee, clabe, clabe_name, status, created_at, updated_at) VALUES ('CX-L68', 9001, 25000, 1500, '002180000000000009', 'T', 'review', datetime('now'), datetime('now'))").run();
  db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9001, '18800000001', 'x', 'V', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
  metrics.reset();
  return metrics.collectDb(db).then(() => {
    const snap = metrics.render();
    assert.ok(/cashout_queue_depth\{status="review"\} 1/.test(snap), '队列深度来自 DB：' + snap.split('\n').find((l) => l.includes('cashout_queue_depth')));
  });
});
