function ensureSchema(db){db.exec(`CREATE TABLE IF NOT EXISTS blind_box_order_contract(
 order_no TEXT PRIMARY KEY REFERENCES blind_box_order(order_no),member_id INTEGER NOT NULL,
 currency TEXT NOT NULL,unit_price_minor INTEGER NOT NULL,total_minor INTEGER NOT NULL,
 source_currency TEXT NOT NULL,source_unit_minor INTEGER NOT NULL,source_total_minor INTEGER NOT NULL,
 rate_snapshot TEXT NOT NULL,rounding_rule TEXT NOT NULL,contract_version INTEGER NOT NULL DEFAULT 2);`);}
function projection(row,contract){return {...row,currency:contract?.currency || null,amount_unit:contract?'minor':'legacy_unverified',amount_contract_version:contract?.contract_version || null};}
function projectMany(db,rows){if(!rows.length)return [];const contracts=db.prepare(`SELECT * FROM blind_box_order_contract WHERE order_no IN (${rows.map(()=>'?').join(',')})`).all(...rows.map(r=>r.order_no));const map=new Map(contracts.map(c=>[c.order_no,c]));return rows.map(row=>projection(row,map.get(row.order_no)));}
module.exports={ensureSchema,projection,projectMany};
