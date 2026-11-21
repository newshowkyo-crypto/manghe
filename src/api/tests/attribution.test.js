// 归因服务测试（任务卡 J08）——parseClickId 各形态 / captureLanding 幂等 / slug 302 分支
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { parseClickId, captureLanding, bindMember, getAttribution, riskFlagBase } = require('../lib/attribution');

function memDb() {
  const db = new Database(':memory:');
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8');
  db.exec(sql);
  return db;
}

function fakeReq(overrides = {}) {
  return {
    query: overrides.query || {},
    headers: overrides.headers || {},
    ip: overrides.ip || '10.1.1.1',
  };
}

test('parseClickId 标准四段（campaign 含下划线）', () => {
  const r = parseClickId('tt_autumn_sale_zone99_cr7_1732180000');
  assert.strictEqual(r.campaign, 'tt_autumn_sale');
  assert.strictEqual(r.zone, 'zone99');
  assert.strictEqual(r.creative, 'cr7');
  assert.strictEqual(r.timestamp, 1732180000);
  assert.strictEqual(r.raw, 'tt_autumn_sale_zone99_cr7_1732180000');
});

test('parseClickId 降级：末段非数字 / 段数不足', () => {
  const r1 = parseClickId('plain_campaign_abc');
  assert.strictEqual(r1.campaign, 'plain_campaign_abc');
  assert.strictEqual(r1.timestamp, null);
  const r2 = parseClickId('a_b_123456');
  assert.strictEqual(r2.campaign, 'a_b_123456'); // 3 段不足 → 整体 campaign
  const r3 = parseClickId('');
  assert.strictEqual(r3.campaign, '');
});

test('captureLanding 落库 + 外部 id 原值透传', () => {
  const db = memDb();
  const req = fakeReq({ query: { click_id: 'tt_c1_z9_c5_1732180000', ttclid: 'ABC-TTCLID-123', fbclid: 'FBXYZ', ref_code: 'KOL1', utm_campaign: 'fall', device_fp: 'fp1' }, headers: { 'user-agent': 'UA-test' } });
  const { row, fresh } = captureLanding(db, req, 'main');
  assert.ok(fresh);
  assert.strictEqual(row.ttclid, 'ABC-TTCLID-123'); // 原值不重建
  assert.strictEqual(row.fbclid, 'FBXYZ');
  assert.strictEqual(row.ref_code, 'KOL1');
  assert.strictEqual(row.campaign, 'tt_c1');
  assert.strictEqual(row.zone, 'z9');
  assert.strictEqual(row.creative, 'c5');
  assert.strictEqual(row.device_fp, 'fp1');
  assert.strictEqual(row.landing, 'main');
});

test('captureLanding 同 click_id 幂等（不重复插）', () => {
  const db = memDb();
  const req = fakeReq({ query: { click_id: 'dup_c_z_c_1732180001' } });
  const first = captureLanding(db, req, 'main');
  const second = captureLanding(db, req, 'main');
  assert.ok(first.fresh && !second.fresh);
  assert.strictEqual(db.prepare('SELECT count(*) c FROM attribution').get().c, 1);
});

test('captureLanding 无 click_id 生成 org_ 内部 id，ttclid 仍保留', () => {
  const db = memDb();
  const { row } = captureLanding(db, fakeReq({ query: { ttclid: 'KEEP-ME' } }), 'store_view');
  assert.ok(row.click_id.startsWith('org_'));
  assert.strictEqual(row.ttclid, 'KEEP-ME');
  assert.strictEqual(row.landing, 'store_view');
});

test('bindMember 回填且不覆盖已有', () => {
  const db = memDb();
  const cid = 'bind_c_z_c_1732180002';
  captureLanding(db, fakeReq({ query: { click_id: cid } }), 'main');
  assert.strictEqual(bindMember(db, cid, 42), 1);
  assert.strictEqual(bindMember(db, cid, 99), 0); // 已绑定不覆盖
  assert.strictEqual(getAttribution(db, cid).member_id, 42);
});

test('riskFlagBase 聚合', () => {
  const db = memDb();
  for (let i = 0; i < 3; i++) {
    captureLanding(db, fakeReq({ query: { device_fp: 'fpX' }, ip: '9.9.9.9' }), 'main');
  }
  const r = riskFlagBase(db, { ip: '9.9.9.9', deviceFp: 'fpX' });
  assert.strictEqual(r.ipCount, 3);
  assert.strictEqual(r.deviceCount, 3);
});
