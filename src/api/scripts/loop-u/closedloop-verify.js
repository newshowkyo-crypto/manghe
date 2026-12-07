/**
 * closedloop-verify.js — U44（LOOP-U）：临时库「导入→上架条件→前台可见」闭环校验（只读）。
 * 与上架守卫同一校验函数（fair.validateBoxEV/validateRecycleEV/msrp.sourcesForGoods）逐盒校验，
 * 输出守卫放行数（应=47）与前台 API 口径（status=1）。
 *
 *   MX_DB_PATH=<库> node scripts/loop-u/closedloop-verify.js
 */
'use strict';
const Database = require('better-sqlite3');
require('../lib/require-db-path')('MX_DB_PATH');

const db = new Database(process.env.MX_DB_PATH, { readonly: true });
const fair = require('../../services/fair');
const msrp = require('../../lib/msrp-source');

const boxes = db.prepare('SELECT id, name, cover_image, status, extra_config FROM blind_box WHERE id >= 9001 ORDER BY id').all();
let guardOk = 0, guardBad = [];
for (const box of boxes) {
  let mx = {};
  try { mx = JSON.parse(box.extra_config || '{}').mx || {}; } catch { mx = {}; }
  const price = mx.price_cents || 0;
  const metas = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE box_id = ? AND status = 1').all(box.id)
    .map((r) => { try { return JSON.parse(r.mx_meta); } catch { return null; } }).filter(Boolean);
  const evr = fair.validateBoxEV({ price, items: metas.map((m) => ({ odds_bps: m.odds_bps || 0, value: m.value_cents || 0 })) });
  const rc = fair.validateRecycleEV({ price, items: metas.map((m) => ({ odds_bps: m.odds_bps || 0, value_cents: m.value_cents || 0, cashout_rate_bps: m.cashout_rate_bps || 8200 })) });
  const srcMap = msrp.sourcesForGoods(db, metas.map((m) => Number(m.goods_id)));
  const allSrc = metas.every((m) => { const g = srcMap.get(Number(m.goods_id)); return g && g.source && Number(m.value_cents) === Number(g.msrp_mx); });
  if (evr.ok && rc.ok && allSrc && price > 0 && box.cover_image) guardOk++;
  else guardBad.push({ id: box.id, ev: evr.ok, rc: rc.ok, src: allSrc, price: !!price, cover: !!box.cover_image });
}
const onSale = db.prepare('SELECT COUNT(*) c FROM blind_box WHERE id >= 9001 AND status = 1').get().c;
console.log('[closedloop] boxes=', boxes.length, 'guard_pass=', guardOk, 'on_sale=', onSale, 'bad=', JSON.stringify(guardBad.slice(0, 3)));
if (guardOk !== boxes.length) { console.error('[closedloop] FAIL (guard)'); process.exit(1); }
if (onSale === 0) console.log('[closedloop] on_sale=0（发布前合规态）——经守卫 API 上架后复跑为终验');
console.log('[closedloop] OK');
