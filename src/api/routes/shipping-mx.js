const express = require('express')
const crypto = require('crypto')
const { getDB } = require('../lib/db')
const authMiddleware = require('../middleware/auth')
const wallet = require('../lib/wallet')
const threePL = require('../services/3pl')
const { receipt } = require('../lib/prize-actions')
const { validateAddress } = require('../lib/mx-address')
const credentials = require('../lib/credential-resolver')
const router = express.Router()
function mxConfig(db) { const row = db.prepare("SELECT value FROM track_settings WHERE key = 'shipping_mx'").get(); const def = { free_threshold_cents: 50000, freight_cents: 12000, eta_days_min: 2, eta_days_max: 5 }; try { return row ? { ...def, ...JSON.parse(row.value) } : def } catch { return def } }
module.exports.mxConfig = mxConfig
function prizeDeliverability(db, prizeId, memberId) {
  const prize = db.prepare('SELECT id, goods_id, goods_name, value_basis FROM prize_record WHERE id = ? AND member_id = ? AND status = 0').get(prizeId, memberId)
  if (!prize) return { error: 'PRIZE_NOT_FOUND' }
  const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(prize.goods_id)
  let mx; try { mx = bg?.mx_meta ? JSON.parse(bg.mx_meta) : null } catch { mx = null }
  return mx ? { prize, mx } : { error: 'MX_META_MISSING' }
}
function compensation(db, shippingId, reason = 'label_failed') {
  return db.transaction(() => {
    const row = db.prepare("SELECT * FROM mx_shipping WHERE shipping_id = ? AND status = 'creating'").get(shippingId)
    if (!row) return false
    db.prepare("UPDATE mx_shipping SET status='failed', failure_reason=?, failed_at=datetime('now'), updated_at=datetime('now') WHERE id=? AND status='creating'").run(reason, row.id)
    if (row.fee > 0) wallet.credit(db, row.member_id, row.fee, 'balance', 'shipping_refund', shippingId, { requestKey: `shipping_refund:${shippingId}` })
    db.prepare('UPDATE prize_record SET status=0, updated_at=datetime(\'now\') WHERE id=? AND member_id=? AND status=2').run(row.prize_record_id, row.member_id)
    return true
  })()
}
function markDelivered(db, row) {
  return db.transaction(() => {
    if (row.status !== 'in_transit' && row.status !== 'delivered') { const e = new Error('ERR_SHIPPING_NOT_IN_TRANSIT: El envío aún no está en tránsito'); e.businessCode = 409; throw e }
    if (row.status === 'delivered') return row
    const prize = db.prepare('SELECT status FROM prize_record WHERE id=? AND member_id=?').get(row.prize_record_id, row.member_id)
    if (!prize || (prize.status !== 2 && prize.status !== 4)) { const e = new Error('ERR_PRIZE_STATE: Estado del premio no permite confirmar recepción'); e.businessCode = 409; throw e }
    if (prize.status === 2) receipt(db, row.member_id, { prize_id: row.prize_record_id })
    db.prepare("UPDATE mx_shipping SET status='delivered', updated_at=datetime('now') WHERE id=? AND status='in_transit'").run(row.id)
    return db.prepare('SELECT * FROM mx_shipping WHERE id=?').get(row.id)
  })()
}
router.get('/api/prizes', authMiddleware, (req, res) => { const db=getDB(); const country=db.prepare('SELECT country_code FROM member WHERE id=?').get(req.user.id)?.country_code || 'MX'; const items=[]; for(const bg of db.prepare('SELECT id,box_id,goods_name,goods_level,mx_meta FROM blind_box_goods WHERE status=1 AND mx_meta IS NOT NULL').all()){let mx;try{mx=JSON.parse(bg.mx_meta)}catch{continue} const deliverable=(mx.deliverable_countries||[]).includes(country)||(mx.deliverable_countries||[]).includes('*'); if(req.query.filter==='deliverable'&&!deliverable)continue; items.push({goods_id:bg.id,box_id:bg.box_id,title:bg.goods_name,level:bg.goods_level,msrp_mx:mx.value_cents||0,fulfill_type:mx.fulfill_type,deliverable,exchange_only:!deliverable})} res.json({code:200,msg:'success',data:{country,items}}) })
router.post('/api/prize/shipping_request', authMiddleware, async (req,res)=>{
  try {
    const db=getDB(); const {user_goods_id,address_id}=req.body||{}; if(!user_goods_id||!address_id)return res.json({code:400,msg:'ERR_BAD_REQUEST: Datos de envío incompletos',data:null})
    const d=prizeDeliverability(db,user_goods_id,req.user.id); if(d.error)return res.json({code:d.error==='PRIZE_NOT_FOUND'?404:422,msg:`ERR_${d.error}: Premio no encontrado`,data:null})
    const member=db.prepare('SELECT country_code FROM member WHERE id=?').get(req.user.id); if((member?.country_code||'MX')!=='MX'||!(d.mx.deliverable_countries||[]).includes('MX')&&!d.mx.deliverable_countries?.includes('*'))return res.json({code:409,msg:'EXCHANGE_ONLY: Este premio solo puede cambiarse por saldo',data:null})
    const addr=db.prepare('SELECT * FROM member_address WHERE id=? AND member_id=?').get(address_id,req.user.id); const checked=validateAddress(addr&&{name:addr.consignee,phone:addr.mobile,province:addr.province,city:addr.city,district:addr.district,detail:addr.detail,postcode:addr.postcode}); if(!addr||!checked.ok)return res.status(422).json({code:422,msg:checked?.msg||'ERR_BAD_ADDRESS: Dirección no válida',data:null})
    const cfg=mxConfig(db), fee=Number(d.prize.value_basis)>=cfg.free_threshold_cents?0:Number(cfg.freight_cents), shippingId='S'+Date.now().toString(36)+crypto.randomBytes(3).toString('hex')
    // K3-NOTE-01：prize_record.goods_id 指向槽位 blind_box_goods.id，goods 表 id 在槽位 mx_meta.goods_id（schema 无 blind_box_goods.goods_id 列）
    const goodsId=Number(d.mx.goods_id)||null; const goods=goodsId?db.prepare('SELECT weight_kg,length_cm,width_cm,height_cm FROM goods WHERE id=?').get(goodsId):null; const parcel={weight_kg:Number(goods?.weight_kg)||1,length_cm:Number(goods?.length_cm)||10,width_cm:Number(goods?.width_cm)||10,height_cm:Number(goods?.height_cm)||10}
    db.transaction(()=>{ const locked=db.prepare("UPDATE prize_record SET status=2,address_id=?,updated_at=datetime('now') WHERE id=? AND member_id=? AND status=0").run(address_id,user_goods_id,req.user.id); if(!locked.changes){const e=new Error('ERR_SHIPPING_EXISTS: Este premio ya tiene un envío en proceso.');e.businessCode=409;throw e} if(fee>0)wallet.debit(db,req.user.id,fee,'balance','shipping_fee',shippingId,{requestKey:`shipping_fee:${shippingId}`}); db.prepare("INSERT INTO mx_shipping (shipping_id,member_id,prize_record_id,address_id,carrier,label_no,fee,status,recipient_name,recipient_phone,recipient_street,recipient_district,recipient_city,recipient_state,recipient_postcode,parcel_weight_kg,parcel_length_cm,parcel_width_cm,parcel_height_cm,created_at,updated_at) VALUES (?,?,?,?,?,NULL,?,'creating',?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))").run(shippingId,req.user.id,user_goods_id,address_id,process.env.TPL_CARRIER||'estafeta',fee,addr.consignee,checked.value.phone,`${addr.detail} ${addr.district}`,addr.district,addr.city,addr.province,addr.postcode,parcel.weight_kg,parcel.length_cm,parcel.width_cm,parcel.height_cm)})()
    // M08：建单双路径——skydropx 态走 createShipment（L34 形状：labelNo/providerRequestId/labelUrl/raw，
    // 带 Idempotency-Key=shipping_id：重试同键 Provider 返回首个建单，只一张面单）并落 040 三列；
    // 其余 provider（mock/estafeta）保持 createLabel。未选 rate 由 skydropx 层显式阻断（L33）。
    try {
      const carrier = process.env.TPL_CARRIER||'estafeta';
      const address = {name:addr.consignee,phone:checked.value.phone,street:`${addr.detail} ${addr.district}`,city:addr.city,state:addr.province,postcode:addr.postcode,country:'MX'};
      let label, providerRequestId=null, labelUrl=null, providerRaw=null;
      if (process.env.TPL_MODE==='skydropx' && threePL.skydropx && threePL.skydropx.createShipment) {
        const client = threePL.skydropx.createOAuthClient({ clientId: credentials.readRuntime('SKYDROPX_CLIENT_ID'), clientSecret: credentials.readRuntime('SKYDROPX_CLIENT_SECRET') });
        if (!client) throw Object.assign(new Error('ERR_3PL_NOT_READY: TPL_MODE=skydropx pero faltan credenciales (SKYDROPX_CLIENT_ID/CLIENT_SECRET o SKYDROPX_API_KEY)'), { code:'ERR_3PL_NOT_READY', businessCode:503 });
        // N01：真实主链 quotation → selectRate → createShipment——先报价选 rate，再带选中承运商建单；
        // 未命中 carrier/service（selectRate=null）→ ERR_3PL_NO_RATE 显式阻断，不建单（补偿事务回滚奖品/运费/发货单）。
        const quotation = await threePL.skydropx.createQuotation(client, { address, parcel });
        const rate = threePL.skydropx.selectRate(quotation, { carrier });
        if (!rate) {
          throw Object.assign(new Error('ERR_3PL_NO_RATE: No hay tarifa disponible para ' + carrier + ' en la cotización de Skydropx'), { code:'ERR_3PL_NO_RATE', businessCode:409 });
        }
        const rateCarrier = String(rate.carrier || rate.carrier_name || carrier).toLowerCase();
        const r = await threePL.skydropx.createShipment(client, rateCarrier, { address, parcel, rate }, { idempotencyKey: shippingId });
        label=r.labelNo; providerRequestId=r.providerRequestId; labelUrl=r.labelUrl; providerRaw=JSON.stringify({ ...(r.raw||{}), selected_rate: { carrier: rate.carrier || rate.carrier_name || null, service: rate.service || rate.service_name || null, total: rate.total ?? null } }).slice(0,2000);
      } else {
        label = await threePL.createLabel(carrier, {address, parcel});
      }
      db.prepare("UPDATE mx_shipping SET status='queued',label_no=?,provider_request_id=?,label_url=?,provider_raw=?,updated_at=datetime('now') WHERE shipping_id=? AND status='creating'").run(label,providerRequestId,labelUrl,providerRaw,shippingId);
      return res.json({code:200,msg:`Envío creado; entrega estimada de ${cfg.eta_days_min} a ${cfg.eta_days_max} días`,data:{shipping_id:shippingId,label_no:label,label_url:labelUrl,fee_mx:fee}})
    } catch(e) { compensation(db,shippingId,e.message); return res.json({code:e.businessCode||503,msg:e.message.includes('ERR_')?e.message:'ERR_3PL_NOT_READY: El servicio de envío no está disponible',data:null}) }
  } catch(e){ return res.json({code:e.businessCode||500,msg:e.message,data:null}) }
})
router.get('/api/prize/shipping/:id/track',authMiddleware,async(req,res)=>{const db=getDB();const row=db.prepare('SELECT * FROM mx_shipping WHERE shipping_id=? AND member_id=?').get(req.params.id,req.user.id);if(!row)return res.json({code:404,msg:'ERR_NOT_FOUND: Envío no encontrado',data:null});let status=row.status;if(process.env.TPL_MODE!=='estafeta'&&process.env.TPL_MODE!=='skydropx')status=threePL.advance(status);if(status==='delivered'&&row.status==='in_transit')markDelivered(db,row);else if(status!==row.status&&status!=='delivered')db.prepare("UPDATE mx_shipping SET status=?,updated_at=datetime('now') WHERE id=?").run(status,row.id);const fresh=db.prepare('SELECT * FROM mx_shipping WHERE id=?').get(row.id);res.json({code:200,msg:'success',data:await threePL.trackView(fresh)})})
router.post('/api/prize/shipping/:id/confirm',authMiddleware,(req,res)=>{try{const db=getDB();const row=db.prepare("SELECT * FROM mx_shipping WHERE shipping_id=? AND member_id=?").get(req.params.id,req.user.id);if(!row)return res.json({code:404,msg:'ERR_NOT_FOUND: Envío no encontrado',data:null});const fresh=markDelivered(db,row);res.json({code:200,msg:'Recepción confirmada',data:fresh})}catch(e){res.json({code:e.businessCode||500,msg:e.message,data:null})}})
router.get('/api/prize/shipping',authMiddleware,(req,res)=>{const rows=getDB().prepare('SELECT * FROM mx_shipping WHERE member_id=? ORDER BY id DESC').all(req.user.id);res.json({code:200,msg:'success',data:rows})})
module.exports = router
module.exports.compensation = compensation
module.exports.markDelivered = markDelivered
module.exports.mxConfig = mxConfig // N47：重新挂载——:57 的 `module.exports = router` 覆盖了 :11 的挂载；运费配置读取函数（N10/G-35）须对外可用
