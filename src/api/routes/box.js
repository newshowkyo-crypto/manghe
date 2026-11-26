/**
 * 原版 H5 box API 路由（R4-P1-04 修复）
 * 恢复 list/detail 端点，保留 probability_snapshot
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 盲盒列表（R4-P1-04: 恢复） ====================
router.get('/list', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const { page = 1, limit = 20, type, box_type, a_type, is_hot, is_new } = req.query;
  const db = getDB();
  
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;
  
  let where = 'WHERE status = 1';
  const params = [];
  
  // These are distinct imported fields. Never ignore a requested gameplay filter.
  if(type!==undefined && type!==''){
    if(/^\d+$/.test(type)){where+=' AND type = ?';params.push(Number(type));}
    else if(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(type)){where+=' AND box_type = ?';params.push(type);}
    else return res.json({code:400,msg:'Tipo de juego no válido.',data:null});
  }
  if(box_type!==undefined && box_type!==''){
    if(/^\d+$/.test(box_type)){where+=" AND box_type GLOB '[0-9]*' AND CAST(box_type AS REAL) = ?";params.push(Number(box_type));}
    else if(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(box_type)){where+=' AND box_type = ?';params.push(box_type);}
    else return res.json({code:400,msg:'Tipo de juego no válido.',data:null});
  }
  if(a_type!==undefined){if(!/^\d+$/.test(a_type))return res.json({code:400,msg:'Subtipo de juego no válido.',data:null});where+=' AND a_type = ?';params.push(Number(a_type));}
  
  if (is_hot === '1') {
    where += ' AND is_hot = 1';
  }
  
  if (is_new === '1') {
    where += ' AND is_new = 1';
  }
  
  const list = db.prepare(`
    SELECT id, name, cover_image, price, box_type, type, a_type, sales_count, is_hot, is_new,
           desc_text, sort, created_at, odds_group_id
    FROM blind_box ${where}
    ORDER BY sort ASC, id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limitNum, offset);
  
  const count = db.prepare(`SELECT COUNT(*) c FROM blind_box ${where}`).get(...params).c;
  
  res.json({ code: 200, msg: 'success', data: { list, total: count, page: pageNum, limit: limitNum } });
});

// ==================== 盲盒详情（R4-P1-04: 恢复） ====================
router.get('/detail/:id', (req, res) => {
  const boxId = /^\d+$/.test(req.params.id)?Number(req.params.id):NaN;
  const db = getDB();
  
  if (!Number.isInteger(boxId) || boxId < 1) {
    return res.json({ code: 400, msg: 'ID de caja misteriosa no válido.', data: null });
  }
  
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  if (!box) {
    return res.json({ code: 404, msg: 'La caja misteriosa no existe o no está disponible.', data: null });
  }
  
  // 获取奖品列表
  const goods = db.prepare(`
    SELECT id, goods_name, goods_image, goods_level, prize_value, stock, rate, odds_id
    FROM blind_box_goods
    WHERE box_id = ? AND status = 1
    ORDER BY goods_level ASC, id ASC
  `).all(boxId);
  
  // 获取概率版本信息
  const version = require('../lib/probability').getActiveVersion(db,boxId);
  
  let probability = null;
  if (version) {
    try {
      const snapshot = JSON.parse(version.snapshot_data);
      probability = {
        version_id: version.id,
        snapshot_hash: version.snapshot_hash,
        odds: snapshot.odds || [],
        total_rate: snapshot.total_rate || 0,
      };
    } catch (e) {
      console.error('Error al interpretar la instantánea de probabilidades:', e.message);
    }
  }
  
  res.json({ code: 200, msg: 'success', data: { ...box, goods, probability } });
});

// ==================== 概率快照 ====================
router.get('/probability_snapshot', (req, res) => {
  const { blind_box_id } = req.query;
  const db = getDB();
  
  const box = db.prepare('SELECT id, odds_group_id FROM blind_box WHERE id = ?').get(blind_box_id);
  if (!box || !box.odds_group_id) {
    return res.json({ code: 404, msg: 'La caja misteriosa no existe o no tiene grupo de probabilidades.', data: null });
  }
  
  const versions = db.prepare('SELECT * FROM probability_version WHERE odds_group_id = ? ORDER BY created_at DESC').all(box.odds_group_id).filter(version=>{
    try{const snapshot=JSON.parse(version.snapshot_data);return snapshot.blind_box?.id===box.id && require('crypto').createHash('sha256').update(version.snapshot_data).digest('hex')===version.snapshot_hash;}catch{return false;}
  });
  
  res.json({ code: 200, msg: 'success', data: versions });
});

module.exports = router;
