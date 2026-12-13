const crypto = require('crypto')
const express = require('express')
const { getDB } = require('../lib/db')
const { compensation, markDelivered } = require('./shipping-mx')
const threePL = require('../services/3pl')
const credentials = require('../lib/credential-resolver')
const router = express.Router()
const secret = () => credentials.readRuntime('TPL_CALLBACK_SECRET')
const rank = { queued: 1, picked: 2, in_transit: 3, delivered: 4 }
// M09：状态映射统一表——英文与西语枚举同表双入口（webhook parseEvent 与轮询 queryStatus 同判）。
// 西语枚举以 Skydropx 常见值为准（[SKYDROPX-NOT-VERIFIED] 沙箱实测后补正——未知值一律 400 拒绝不猜测）。
const STATUS_MAP = {
  queued: 'queued', created: 'queued', pendiente: 'queued', pendiente_recoleccion: 'queued',
  picked: 'picked', picked_up: 'picked', last_mile: 'in_transit', recolectado: 'picked', recogido: 'picked',
  in_transit: 'in_transit', transit: 'in_transit', en_transito: 'in_transit', en_camino: 'in_transit',
  delivered: 'delivered', entregado: 'delivered',
};
function verify(raw, signature) { const key=secret(); if(!key||!signature)return false; const expected=crypto.createHmac('sha256',key).update(raw).digest('hex'); const a=Buffer.from(expected),b=Buffer.from(String(signature)); if(a.length!==b.length)return false; return crypto.timingSafeEqual(a,b) } // L35：长度守卫——错签长度不等时 401 而非 RangeError 500
function parseEvent(body) { const id=body.event_id||body.eventId||body.id; const label=body.label_no||body.labelNo||body.tracking_number; const state=body.status||body.state; const mapped=STATUS_MAP[String(state||'').toLowerCase()]; return id&&label&&mapped?{id,label,status:mapped,body}:{error:true} }
function handleCallback(db, req, res) {
  const raw=(req.rawBody||Buffer.from(JSON.stringify(req.body||{}))).toString(); if(!verify(raw,req.headers['x-signature']))return res.status(401).json({code:401,msg:'ERR_INVALID_SIGNATURE: Firma no válida',data:null}); const event=parseEvent(req.body||{}); if(event.error)return res.status(400).json({code:400,msg:'ERR_BAD_CALLBACK: Evento no válido',data:null})
  try { const result=db.transaction(()=>{ const row=db.prepare('SELECT * FROM mx_shipping WHERE label_no=?').get(event.label); if(!row)return {code:404,msg:'ERR_NOT_FOUND: Envío no encontrado'}; const seen=db.prepare('SELECT id FROM mx_shipping_event WHERE shipping_id=? AND event_id=?').get(row.id,event.id); if(seen)return {code:200,data:{duplicate:true}}; const oldRank=rank[row.status]||0,newRank=rank[event.status]; if(newRank<oldRank||row.status==='delivered'){db.prepare('INSERT INTO mx_shipping_event (shipping_id,event_id,status,payload,created_at) VALUES (?,?,?,?,datetime(\'now\'))').run(row.id,event.id,event.status,JSON.stringify(event.body));return {code:200,data:{status:row.status}}} if(event.status==='delivered') { const fresh={...row,status:'in_transit'}; markDelivered(db,fresh) } else db.prepare('UPDATE mx_shipping SET status=?,updated_at=datetime(\'now\') WHERE id=?').run(event.status,row.id); db.prepare('INSERT INTO mx_shipping_event (shipping_id,event_id,status,payload,created_at) VALUES (?,?,?,?,datetime(\'now\'))').run(row.id,event.id,event.status,JSON.stringify(event.body)); return {code:200,data:{status:event.status}} })(); return res.status(result.code).json(result) } catch(e){return res.status(e.businessCode||500).json({code:e.businessCode||500,msg:e.message,data:null})}
}
router.post('/api/callback/3pl',(req,res)=>handleCallback(getDB(),req,res))
async function pollTick(db, now = Date.now()) {
  const rows = db.prepare("SELECT * FROM mx_shipping WHERE status IN ('creating','queued','picked','in_transit')").all()
  for (const row of rows) {
    try {
      if (row.status === 'creating') {
        if (now - new Date(row.created_at.replace(' ', 'T') + 'Z').getTime() > 600000) compensation(db, row.shipping_id, 'creating_timeout')
        continue
      }
      if (threePL.mode() === 'mock') continue
      if (!row.label_no) {
        if (threePL.mode() === 'skydropx' && row.provider_request_id) {
          const label = await threePL.skydropx.pendingLabel(row.provider_request_id)
          if (label?.labelNo) db.prepare("UPDATE mx_shipping SET label_no=?, label_url=?, updated_at=datetime('now') WHERE id=? AND label_no IS NULL").run(label.labelNo, label.labelUrl, row.id)
        }
        continue
      }
      const status = await threePL.queryStatus(row.carrier, row)
      if (status === 'delivered') {
        db.prepare("UPDATE mx_shipping SET status='in_transit' WHERE id=? AND status IN ('queued','picked')").run(row.id)
        markDelivered(db, { ...row, status: 'in_transit' })
      } else if (rank[status] > rank[row.status]) {
        db.prepare("UPDATE mx_shipping SET status=?,updated_at=datetime('now') WHERE id=? AND status=?").run(status, row.id, row.status)
      }
    } catch (e) { console.error('[3pl-poll]', e.code || 'ERR_3PL_POLL') }
  }
}
function startJobs(db) {
  async function tick() {
    try { if (threePL.mode() !== 'mock') await pollTick(db) }
    catch (e) { console.error('[3pl-poll]', e.code || 'ERR_3PL_POLL') }
    finally { setTimeout(tick, 60000).unref() }
  }
  return setTimeout(tick, 1000).unref()
}
module.exports=router; module.exports.handleCallback=handleCallback; module.exports.pollTick=pollTick; module.exports.startJobs=startJobs; module.exports.STATUS_MAP=STATUS_MAP
