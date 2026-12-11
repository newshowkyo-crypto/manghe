/**
 * 平台出赏总览：GET /admin/statistics/overall
 * 走查发现的缺陷：流水汇总里判断的是未定义变量 since（应为 todayOnly），接口每次调用都抛异常、恒定返回 500，
 * 后台首页只弹「服务器内部错误」。本测试钉住三点：接口返回 code=0；「今日」口径只统计当天流水；
 * 「累计」口径不按时间过滤。用真实挂载支架（schema.sql + 迁移后的夹具库）在随机端口起应用；全程只读业务表。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startApp, stopApp, request, signAdmin } = require('./helpers/retired-routes');

const DB_PATH = path.join(os.tmpdir(), `api-admin-statistics-overall-${process.pid}.db`);
// 临时应用的签名密钥：每次随机生成，文件里不写任何可用的口令
process.env.JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(24).toString('hex');

const OLD = '2020-01-01 00:00:00';
let handle = null;
let token = null;

const overall = async () => (await request('GET', handle.url + '/admin/statistics/overall', { token })).body;

test('支架：起应用，造「今日 1 条 + 历史 1 条」的开盒 / 奖品 / 流水夹具', async () => {
  handle = await startApp({ dbPath: DB_PATH });
  token = signAdmin(1, process.env.JWT_SECRET);
  const db = handle.db;
  const open = db.prepare(`INSERT INTO fair_open_record (open_id, member_id, box_id, server_seed_id, client_seed, nonce, ticket, goods_id, created_at)
                           VALUES (?, 9001, 8001, 1, 'seed', 1, 1, 10000, ?)`);
  open.run('open-old', OLD);
  open.run('open-today', 'now');
  const prize = db.prepare(`INSERT INTO prize_record (order_no, member_id, box_id, goods_id, created_at) VALUES (?, 9001, 8001, 10000, ?)`);
  prize.run('prize-old', OLD);
  prize.run('prize-today', 'now');
  const ledger = db.prepare(`INSERT INTO mx_wallet_ledger (member_id, pool, direction, amount_cents, source, balance_after_cents, created_at)
                             VALUES (9001, 'purchase', 'credit', ?, ?, 0, ?)`);
  ledger.run(1500, 'deposit', 'now');
  ledger.run(700, 'recycle', 'now');
  ledger.run(2500, 'recycle', OLD);
});

test('平台出赏总览：接口返回 code=0（此前恒定 500），六个指标齐全', async () => {
  const body = await overall();
  assert.strictEqual(body && body.code, 0, 'code 应为 0，实际 ' + JSON.stringify(body).slice(0, 200));
  const stats = body.data.stats;
  assert.strictEqual(stats.length, 6, '六个指标');
  assert.deepStrictEqual(stats.map((s) => typeof s.value), ['number', 'number', 'string', 'number', 'number', 'string'], '计数为数字、金额为格式化字符串');
});

test('平台出赏总览：「今日」只算当天，「累计」不按时间过滤', async () => {
  const by = Object.fromEntries((await overall()).data.stats.map((s) => [s.label, s.value]));
  assert.strictEqual(by['Aperturas de hoy'], 1, '今日开盒 1（历史 1 条不计）');
  assert.strictEqual(by['Premios de hoy'], 1, '今日奖品 1');
  assert.strictEqual(by['Aperturas totales'], 2, '累计开盒 2');
  assert.strictEqual(by['Premios totales'], 2, '累计奖品 2');
  assert.match(by['Recargas de hoy'], /MXN 15\.00/, '今日充值只含当天那笔 1500 分');
  assert.match(by['Reciclajes acumulados'], /MXN 32\.00/, '累计回收 = 当天 700 + 历史 2500 = 3200 分');
});

test('拆除：停临时应用并删除夹具库', async () => {
  await stopApp(handle);
  for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(DB_PATH + suffix); } catch { /* 无此文件 */ } }
});
