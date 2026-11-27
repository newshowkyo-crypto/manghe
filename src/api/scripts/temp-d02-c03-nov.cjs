const __dbPath = require('./require-db-path')();
const Database = require('better-sqlite3');
const db = new Database(__dbPath, { readonly: true });

const noVersionOrders = db.prepare(`
  SELECT bo.*, bc.order_no as contract_order_no
  FROM blind_box_order bo
  LEFT JOIN blind_box_order_contract bc ON bo.order_no = bc.order_no
  WHERE bo.version_id IS NULL AND bo.created_at >= '2026-11-09 06:57:42'
`).all();

console.log('R14 no-version orders without contract:', noVersionOrders.length);
noVersionOrders.forEach(o => {
  console.log(JSON.stringify({
    order_no: o.order_no,
    created_at: o.created_at,
    member_id: o.member_id,
    box_id: o.box_id,
    status: o.status,
    total_price: o.total_price
  }));
});

db.close();
