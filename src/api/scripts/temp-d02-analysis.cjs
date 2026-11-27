const __dbPath = require('./require-db-path')();
const Database = require('better-sqlite3');
const db = new Database(__dbPath, { readonly: true });

// 检查不匹配的 prize_record
const mismatches = db.prepare(`
  SELECT pr.id, pr.version_id, pr.snapshot_hash, pv.snapshot_hash as version_hash, pr.order_no, pr.created_at
  FROM prize_record pr
  JOIN probability_version pv ON pr.version_id = pv.id
  WHERE pr.snapshot_hash != pv.snapshot_hash
  LIMIT 20
`).all();
console.log('Mismatched prize_records (first 20):');
mismatches.forEach(r => console.log(JSON.stringify(r)));

// 检查无效 order_no
const invalidOrders = db.prepare(`
  SELECT pr.id, pr.order_no, pr.version_id, pr.created_at
  FROM prize_record pr
  LEFT JOIN blind_box_order bo ON pr.order_no = bo.order_no
  WHERE bo.order_no IS NULL AND pr.order_no NOT LIKE 'TEST-%'
  LIMIT 10
`).all();
console.log('\nInvalid order_no (first 10):');
invalidOrders.forEach(r => console.log(JSON.stringify(r)));

// 检查无 prize_record 的已支付订单
const noPrize = db.prepare(`
  SELECT bo.order_no, bo.member_id, bo.status, bo.created_at
  FROM blind_box_order bo
  LEFT JOIN prize_record pr ON bo.order_no = pr.order_no
  WHERE pr.order_no IS NULL AND bo.status = 2
  LIMIT 10
`).all();
console.log('\nPaid orders without prize_record (first 10):');
noPrize.forEach(r => console.log(JSON.stringify(r)));

db.close();
