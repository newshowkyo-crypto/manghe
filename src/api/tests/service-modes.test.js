const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const { startApp, stopApp, signAdmin, signMember, request } = require('./helpers/retired-routes');

test('管理页配置 → 模拟/真实 → 通道请求与签名回执（仅本地）', async t => {
  const pwd = crypto.randomBytes(16).toString('hex');
  Object.assign(process.env, {
    JWT_SECRET: crypto.randomBytes(24).toString('hex'), CONFIG_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    NODE_ENV: 'test', PUBLIC_BASE_URL: 'https://store.example', SMS_PROVIDER: 'mock',
    TPL_MODE: 'mock', PAYOUT_MODE: 'mock', PAYOUT_PROVIDER: 'mock', SKYDROPX_URL: '',
  });
  const handle = await startApp({ dbPath: path.join(os.tmpdir(), 'service-modes-' + process.pid + '.db') });
  t.after(() => stopApp(handle));
  const { db, url } = handle;
  db.prepare("INSERT OR REPLACE INTO auth_group (id,name,rules,status) VALUES (1,'super','[\"*\"]',1)").run();
  db.prepare("INSERT OR REPLACE INTO admin (id,username,password,status,group_id,session_version) VALUES (1,'local',?,1,1,0)").run(bcrypt.hashSync(pwd, 4));
  const token = signAdmin(1, process.env.JWT_SECRET);
  const post = async (p, body) => (await request('POST', url + p, { token, body })).body;
  const center = async (p, body) => post('/admin/config/center/' + p, { confirm_password: pwd, ...body });
  const switchTo = (group, mock = false) => center('mode', { group, mock });
  const get = async p => (await request('GET', url + p, { token })).body.data;
  const localFetch = global.fetch;
  const calls = [];
  let rejectSms = false;
  t.mock.method(global, 'fetch', async (u, opts) => {
    if (String(u).startsWith(url + '/')) return localFetch(u, opts);
    calls.push([String(u), opts]);
    if (u.includes('api.twilio.com')) return Response.json(rejectSms ? { message: 'failed' } : { sid: 'SM-local' }, { status: rejectSms ? 400 : 201 });
    if (u.includes('aliyuncs.com')) return Response.json({ ResponseCode: 'OK' });
    if (u.endsWith('/payouts')) return Response.json({ payout_txn_id: 'txn' });
    if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'local' });
    if (u.endsWith('/quotations')) return Response.json({ is_completed: true, rates: [{ id: 'r', provider_name: 'DHL', success: true }] });
    if (u.endsWith('/shipments/')) return Response.json({ data: { id: 'ship' }, included: [{ attributes: { tracking_number: 'track', label_url: 'https://labels.example/pdf' } }] });
    if (u.includes('/tracking?')) return Response.json({ data: [{ attributes: { status: 'picked_up' } }] });
    if (u.endsWith('/labels')) return Response.json({ labelNumber: 'est' });
    throw Error('Unexpected provider request');
  });
  const sms = require('../services/sms');
  const tpl = require('../services/3pl');
  const payout = require('../services/payout');
  const initial = await get('/admin/config/center/channels');
  assert.equal(initial.channels.sms.mode, 'mock');
  assert.equal(initial.channels.sms.groups['sms.twilio'].keys.length, 3);
  assert.equal((await switchTo('sms.twilio')).code, 422);
  assert.equal((await center('mode', { group: 'sms.twilio', mock: false, confirm_password: 'wrong' })).code, 422);
  assert.equal((await center('secret', { key: 'PAYOUT_MODE', value: 'real' })).code, 409);
  const secret = 's'.repeat(32);
  const smsSaved = await center('channels/save', { channel: 'sms', values: {
    SMS_TWILIO_ACCOUNT_SID: 'AC' + 'c'.repeat(32), SMS_TWILIO_AUTH_TOKEN: secret, SMS_TWILIO_FROM: '+15555550101',
    SMS_ALIYUN_ACCESS_KEY_ID: 'local-id', SMS_ALIYUN_ACCESS_KEY_SECRET: secret, SMS_ALIYUN_SIGN_NAME: 'store',
  } });
  assert.equal(smsSaved.code, 200);
  assert.ok(!JSON.stringify(smsSaved).includes(secret));
  assert.equal(sms.config().mock, true);
  const send = mobile => post('/api/login/send_sms', { mobile });
  assert.equal((await send('5512345678')).data.mock, true);
  process.env.MANGHE_PREVIEW_ONLY = '1';
  assert.equal((await switchTo('sms.twilio')).code, 422);
  delete process.env.MANGHE_PREVIEW_ONLY;
  assert.equal((await switchTo('sms.twilio')).code, 200);
  assert.equal(db.prepare('SELECT used FROM sms_code_log ORDER BY id DESC LIMIT 1').get().used, 1);
  assert.equal(calls.length, 0);
  assert.equal((await send('5512345679')).data, null);
  assert.equal(new URLSearchParams(calls.at(-1)[1].body).get('To'), '+525512345679');
  rejectSms = true;
  assert.equal((await send('5512345680')).code, 503);
  assert.equal((await send('5512345680')).code, 429);
  assert.equal((await center('secret/revoke', { key: 'SMS_TWILIO_AUTH_TOKEN' })).code, 200);
  assert.equal((await send('5512345681')).code, 503);
  assert.equal((await switchTo('sms.aliyun')).code, 200);
  assert.equal((await send('5512345682')).code, 200);
  assert.equal(new URLSearchParams(calls.at(-1)[1].body).get('Action'), 'SendMessageToGlobe');
  assert.equal((await switchTo('sms.aliyun', true)).code, 200);
  process.env.NODE_ENV = 'production';
  assert.equal((await switchTo('sms.aliyun', true)).code, 422);
  process.env.NODE_ENV = 'test';

  const save = (group, values) => center('providers/save', { group, values });
  assert.equal((await save('tpl.estafeta', { ESTAFETA_KEY: secret, ESTAFETA_URL: 'https://labels.example' })).code, 200);
  assert.equal((await switchTo('tpl.estafeta')).code, 200);
  assert.equal(await tpl.createLabel('estafeta', {}), 'est');
  assert.equal(calls.at(-1)[0], 'https://labels.example/labels');
  const address = { name: 'Test', phone: '5512345678', city: 'CDMX', district: 'Centro', state: 'CDMX', street: 'Calle 1', postcode: '01000' };
  const parcel = { weight_kg: 1, height_cm: 10, width_cm: 10, length_cm: 10 };
  assert.equal((await save('tpl.skydropx', {
    TPL_CARRIER: 'dhl', SKYDROPX_CLIENT_ID: 'cid', SKYDROPX_CLIENT_SECRET: secret,
    SHIP_FROM_NAME: 'Shop', SHIP_FROM_PHONE: '5512345678', SHIP_FROM_STREET: 'Calle 2', SHIP_FROM_DISTRICT: 'Centro',
    SHIP_FROM_CITY: 'CDMX', SHIP_FROM_STATE: 'CDMX', SHIP_FROM_ZIP: '01000', SHIP_FROM_EMAIL: 'store@example.com',
    SHIP_FROM_COMPANY: 'Shop', SHIP_FROM_REFERENCE: 'Gate', SHIP_PACKAGE_TYPE: '4G', SHIP_CONSIGNMENT_NOTE: '53102400',
  })).code, 200);
  assert.equal((await switchTo('tpl.skydropx')).code, 200);
  assert.equal(tpl.mode(), 'skydropx');
  const sky = tpl.skydropx;
  db.prepare("UPDATE member SET country_code='MX' WHERE id=9001").run();
  db.prepare("INSERT INTO goods (id,name,price,weight_kg,length_cm,width_cm,height_cm) VALUES (5101,'Gift',60000,?,?,?,?)").run(parcel.weight_kg, parcel.length_cm, parcel.width_cm, parcel.height_cm);
  db.prepare("INSERT INTO blind_box_goods (id,box_id,goods_name,rate,mx_meta) VALUES (6101,1,'Gift',1000,?)")
    .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'], goods_id: 5101 }));
  const prize = db.prepare("INSERT INTO prize_record (member_id,box_id,goods_id,goods_name,order_no,prize_value,status,value_basis) VALUES (9001,1,6101,'Gift','gift-1',60000,0,60000)").run();
  const recipient = db.prepare('INSERT INTO member_address (member_id,consignee,mobile,province,city,district,detail,postcode) VALUES (9001,?,?,?,?,?,?,?)')
    .run(address.name, address.phone, address.state, address.city, address.district, address.street, address.postcode);
  const shipping = await request('POST', url + '/api/prize/shipping_request', {
    token: signMember(9001, process.env.JWT_SECRET), body: { user_goods_id: prize.lastInsertRowid, address_id: recipient.lastInsertRowid },
  });
  assert.equal(shipping.body.code, 200, shipping.body.msg);
  assert.equal(shipping.body.data.label_no, 'track');
  assert.equal(calls.at(-2)[0], 'https://api-pro.skydropx.com/api/v1/quotations');
  assert.equal((await switchTo('tpl.skydropx', true)).code, 422);
  const body = JSON.parse(calls.at(-1)[1].body);
  assert.equal(body.shipment.rate_id, 'r');
  assert.equal(body.shipment.address_from.street1, 'Calle 2');
  assert.equal(await tpl.queryStatus('dhl', { label_no: 'track', carrier: 'dhl' }), 'picked');

  assert.equal((await save('payout.generic', { GENERIC_PAYOUT_BASE_URL: 'http://bad.example' })).code, 422);
  assert.equal((await save('payout.generic', { GENERIC_PAYOUT_BASE_URL: 'https://spei.example', GENERIC_PAYOUT_API_KEY: 'test-key', GENERIC_PAYOUT_SECRET: secret })).code, 200);
  assert.equal(payout.mode(), 'mock');
  assert.equal((await switchTo('payout.generic')).code, 200);
  assert.equal(payout.mode(), 'real');
  db.prepare("INSERT INTO cashout (cashout_id,member_id,amount,fee,clabe,clabe_name,status,country,currency) VALUES ('local',1,100,0,'123456789012345678','TEST','approved','MX','MXN')").run();
  const row = db.prepare("SELECT * FROM cashout WHERE cashout_id='local'").get();
  assert.equal((await switchTo('sms.aliyun')).code, 200);
  const restart = require('node:child_process').execFileSync(process.execPath, ['-e', `
    const check = require('./lib/prod-startup-check');
    const errors = check.checkSecrets(process.env, null).filter(s => /SMS_|PAYOUT|TPL|SKYDROPX/.test(s));
    console.log(JSON.stringify([require('./services/sms').config().provider, require('./services/3pl').mode(), require('./services/payout').mode(), errors]));
  `], { cwd: path.join(__dirname, '..'), env: { ...process.env, NODE_ENV: 'production' } });
  assert.deepEqual(JSON.parse(restart.toString().trim().split('\n').at(-1)), ['aliyun', 'skydropx', 'real', []]);
  const paid = await post('/admin/cashout/local/paid', {});
  assert.equal(paid.code, 200, paid.msg);
  assert.equal(calls.at(-1)[0], 'https://spei.example/payouts');
  assert.equal(JSON.parse(calls.at(-1)[1].body).callback_url, 'https://store.example/api/callback/payout/generic');
  assert.equal((await switchTo('payout.generic', true)).code, 422);
  const receipt = { payout_id: 'local', txn_id: 'txn', amount_minor: 100, currency: 'MXN', status: 'PAID' };
  const sig = crypto.createHmac('sha256', secret).update(JSON.stringify(receipt)).digest('hex');
  const callback = await request('POST', url + '/api/callback/payout/generic', { body: receipt, headers: { 'x-signature': sig } });
  assert.equal(callback.body.code, 200);
  assert.equal(db.prepare('SELECT provider_status FROM cashout WHERE id=?').get(row.id).provider_status, 'paid');
  assert.equal((await switchTo('payout.generic', true)).code, 200);
  assert.equal(payout.mode(), 'mock');
  for (const name of ['providers', 'channels', 'audit']) assert.ok(!JSON.stringify(await get('/admin/config/center/' + name)).includes(secret));
});
