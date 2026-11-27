const __dbPath = require('./require-db-path')();
const Database = require('better-sqlite3');
const db = new Database(__dbPath, { readonly: true });

const orders = db.prepare('SELECT * FROM blind_box_order ORDER BY created_at DESC LIMIT 200').all();
const contracts = db.prepare('SELECT order_no FROM blind_box_order_contract').all();
const contractNos = new Set(contracts.map(c => c.order_no));

const realOrders = orders.filter(o => !o.order_no.startsWith('R13-') && !o.order_no.startsWith('TEST-'));
const withoutContract = realOrders.filter(o => !contractNos.has(o.order_no));

console.log('Orders without contract:', withoutContract.length);
console.log('Sample orders without contract:');
withoutContract.slice(0, 10).forEach(o => {
  console.log(JSON.stringify({
    order_no: o.order_no,
    created_at: o.created_at,
    member_id: o.member_id,
    box_id: o.box_id,
    status: o.status
  }));
});

// 检查这些订单的 order_no 格式
console.log('\nOrder no patterns:');
const patterns = {};
withoutContract.forEach(o => {
  const prefix = o.order_no.split('-').slice(0, 2).join('-');
  patterns[prefix] = (patterns[prefix] || 0) + 1;
});
console.log(patterns);

// 检查有合约的订单的时间范围
const withContract = realOrders.filter(o => contractNos.has(o.order_no));
if (withContract.length > 0) {
  console.log('\nOrders with contract time range:');
  console.log('Min:', withContract.map(o => o.created_at).sort()[0]);
  console.log('Max:', withContract.map(o => o.created_at).sort().pop());
}

db.close();
