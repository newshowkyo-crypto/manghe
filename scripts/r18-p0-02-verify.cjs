#!/usr/bin/env node
// Verify R17-P0-02 delivery state machine through real HTTP.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('../src/api/node_modules/better-sqlite3');
const fixture = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const apiBase = process.argv[3] || 'http://127.0.0.1:3950';
const dbPath = process.argv[4];
const db = new Database(dbPath, { readonly: true });
const owner = { id: fixture.owner_id, mobile: fixture.owner_mobile, password: fixture.owner_password };
const other = { id: fixture.other_id, mobile: fixture.other_mobile, password: fixture.other_password };
const prizeId = fixture.prize_id;
const ownerAddress = fixture.address_id;
const otherAddress = fixture.other_address_id;

async function request(method, url, body, token) {
  const res = await fetch(apiBase + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}
function assert(name, condition, detail) { console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`); if (!condition) process.exitCode = 1; }
function prize() { return db.prepare('SELECT * FROM prize_record WHERE id=?').get(prizeId); }
(async () => {
  const ownerLogin = await request('POST', '/api/login/account_login', { account: owner.mobile, password: owner.password });
  const otherLogin = await request('POST', '/api/login/account_login', { account: other.mobile, password: other.password });
  assert('owner login', ownerLogin.body?.code === 200, ownerLogin.body);
  assert('other login', otherLogin.body?.code === 200, otherLogin.body);
  const token = ownerLogin.body?.data?.token;
  const otherToken = otherLogin.body?.data?.token;

  // originalApi 会把 {code,msg,data} 解包成 data。
  const list = await request('GET', '/api/member/my_address', null, token);
  assert('owner address list is array with 1', Array.isArray(list.body?.data) && list.body.data.length === 1 && list.body.data[0].id === ownerAddress, list.body);
  const otherList = await request('GET', '/api/member/my_address', null, otherToken);
  assert('other address list separate', Array.isArray(otherList.body?.data) && otherList.body.data.length === 1 && otherList.body.data[0].id === otherAddress, otherList.body);

  const badOther = await request('POST', '/api/order/apply_deliver', { prize_id: prizeId, address_id: otherAddress }, token);
  assert('other address rejected', badOther.body?.code === 404, badOther.body);
  const before = prize();
  assert('failed apply does not change status', before.status === 0 && before.address_id === 0, before);

  const apply = await request('POST', '/api/order/apply_deliver', { prize_id: prizeId, address_id: ownerAddress }, token);
  const afterApply = prize();
  assert('apply deliver success', apply.body?.code === 200, apply.body);
  assert('status 0->2 and address bound', afterApply.status === 2 && afterApply.address_id === ownerAddress, afterApply);

  const duplicate = await request('POST', '/api/order/apply_deliver', { prize_id: prizeId, address_id: ownerAddress }, token);
  assert('duplicate apply rejected', duplicate.body?.code === 400, duplicate.body);
  const afterDup = prize();
  assert('duplicate apply no extra change', afterDup.status === 2 && afterDup.address_id === ownerAddress, afterDup);

  const wrongOwner = await request('POST', '/api/order/confirm_deliver', { prize_id: prizeId }, otherToken);
  assert('other member receipt rejected', wrongOwner.body?.code === 404, wrongOwner.body);

  const receipt = await request('POST', '/api/order/confirm_deliver', { prize_id: prizeId }, token);
  const afterReceipt = prize();
  assert('confirm receipt success', receipt.body?.code === 200, receipt.body);
  assert('status 2->4', afterReceipt.status === 4, afterReceipt);

  const receiptAgain = await request('POST', '/api/order/confirm_deliver', { prize_id: prizeId }, token);
  assert('duplicate receipt rejected', receiptAgain.body?.code === 400, receiptAgain.body);

  console.log(JSON.stringify({ prizeId, ownerAddress, otherAddress, before, afterApply, afterDup, afterReceipt }, null, 2));
})();
