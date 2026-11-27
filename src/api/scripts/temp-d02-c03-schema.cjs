const __dbPath = require('./require-db-path')();
const Database = require('better-sqlite3');
const db = new Database(__dbPath, { readonly: true });

console.log('blind_box_order columns:');
const orderCols = db.prepare("PRAGMA table_info(blind_box_order)").all();
orderCols.forEach(c => console.log(`  ${c.name} (${c.type})`));

console.log('\nblind_box_order_contract columns:');
const contractCols = db.prepare("PRAGMA table_info(blind_box_order_contract)").all();
contractCols.forEach(c => console.log(`  ${c.name} (${c.type})`));

db.close();
