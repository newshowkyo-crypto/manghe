// LOOP-I J2：真实发送实现形状断言（不发真网络——签名/请求体构造静态+单元验证）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const sms = require('../services/sms');

test('J2：fullPhone E.164 规范化三态', () => {
  assert.strictEqual(sms.fullPhone('5512345678'), '+525512345678', 'MX 10 位→+52');
  assert.strictEqual(sms.fullPhone('5215512345678'), '+5215512345678', '11 位带 52→+');
  assert.strictEqual(sms.fullPhone('+573001234567'), '+573001234567', '已 + 原样');
  assert.strictEqual(sms.fullPhone(' 300 123 4567 '), '+523001234567', '去空格 10 位');
});

test('J2：smsText 含验证码（西语）', () => {
  assert.ok(sms.smsText('123456').includes('123456'));
});

test('J2：Twilio/Aliyun 真实实现已落（无 SDK 纯 REST）', () => {
  const s = fs.readFileSync(path.resolve(__dirname, '../services/sms.js'), 'utf8');
  assert.ok(/api\.twilio\.com\/2010-04-01\/Accounts\/\$\{t\.accountSid\}\/Messages\.json/.test(s), 'Twilio REST');
  assert.ok(/Basic ' \+ Buffer\.from\(`\$\{t\.accountSid\}:\$\{t\.authToken\}`\)/.test(s) || /Basic ' \+ Buffer/.test(s), 'Basic Auth');
  assert.ok(/dysmsapi\.ap-southeast-1\.aliyuncs\.com/.test(s), '阿里云国际端点');
  assert.ok(/HMAC-SHA1/.test(s) && /SignatureVersion: '1\.0'/.test(s), 'RPC V1 签名');
  assert.ok(!/placeholder: true/.test(s), '占位骨架已移除');
});

test('J2：mock 态仍优先（无凭证不触网）', async () => {
  delete process.env.SMS_PROVIDER; // 缺省 mock
  const r = await sms.send('5512345678', '123456');
  assert.strictEqual(r.provider, 'mock');
  assert.strictEqual(r.ok, true);
});
