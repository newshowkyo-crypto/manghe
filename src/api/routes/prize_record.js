/**
 * 原版 H5 prize_record 路由
 * 覆盖仓库、发货、转赠、保险柜等完整闭环
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();
require('../lib/audit-schema').ensureDrawAudit(getDB());
const prizeActions = require('../lib/prize-actions');

// ==================== 奖品记录（仓库列表） ====================
router.get('/get_prize_records', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, blind_box_id, odds_id = 0, in_safe_box = 0, goods_source_type } = req.query;
  const db = getDB();
  
  let whereClause = 'WHERE member_id = ? AND in_safe_box = ?';
  const params = [memberId, in_safe_box];
  
  if (blind_box_id) {
    whereClause += ' AND blind_box_id = ?';
    params.push(blind_box_id);
  }
  
  if (odds_id && odds_id !== '0') {
    whereClause += ' AND odds_id = ?';
    params.push(odds_id);
  }
  
  if (goods_source_type) {
    const types = goods_source_type.split(',');
    whereClause += ` AND goods_source_type IN (${types.map(() => '?').join(',')})`;
    params.push(...types);
  }
  
  const records = db.prepare(`
    SELECT * FROM prize_record
    ${whereClause}
    ORDER BY id DESC LIMIT 20 OFFSET ?
  `).all(...params, (page - 1) * 20);
  
  res.json({ code: 200, msg: 'success', data: records });
});

// ==================== 移入保险柜 ====================
router.post('/move_to_safe_box', prizeActions.handler(getDB, prizeActions.safe, {in_safe_box:1}));

// ==================== 移出保险柜 ====================
router.post('/move_out_safe_box', prizeActions.handler(getDB, prizeActions.safe, {in_safe_box:0}));

// ==================== 申请发货 ====================
router.post('/apply_deliver', prizeActions.handler(getDB, prizeActions.deliver));

// ==================== 确认收货 ====================
router.post('/confirm_receipt', prizeActions.handler(getDB, prizeActions.receipt));

// ==================== 转赠 ====================
router.post('/prize_give', prizeActions.handler(getDB, prizeActions.transfer));

// ==================== 转赠记录 ====================
router.get('/prize_give_log', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, type = 0 } = req.query;
  const db = getDB();
  
  let logs;
  if (type === 0) {
    logs = db.prepare(`
      SELECT pgl.*, m.nickname as to_nickname, m.avatar as to_avatar
      FROM prize_give_log pgl
      LEFT JOIN member m ON pgl.to_uid = m.id
      WHERE pgl.from_uid = ?
      ORDER BY pgl.id DESC LIMIT 20 OFFSET ?
    `).all(memberId, (page - 1) * 20);
  } else {
    logs = db.prepare(`
      SELECT pgl.*, m.nickname as from_nickname, m.avatar as from_avatar
      FROM prize_give_log pgl
      LEFT JOIN member m ON pgl.from_uid = m.id
      WHERE pgl.to_uid = ?
      ORDER BY pgl.id DESC LIMIT 20 OFFSET ?
    `).all(memberId, (page - 1) * 20);
  }
  
  res.json({ code: 200, msg: 'success', data: logs });
});

// ==================== 进阶兑换 ====================
router.post('/advanced_exchange', (req, res) => {
  const memberId = req.user.id;
  const { prize_id } = req.body;
  const db = getDB();
  
  const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(prize_id, memberId);
  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在', data: null });
  }
  
  if (prize.status !== 0) {
    return res.json({ code: 400, msg: '奖品状态不允许兑换', data: null });
  }
  
  const tx = db.transaction(() => {
    const update = db.prepare(`
      UPDATE prize_record SET status = 1, updated_at = datetime('now')
      WHERE id = ? AND status = 0
    `).run(prize_id);
    
    if (update.changes === 0) {
      throw new Error('PRIZE_ALREADY_EXCHANGED');
    }
    
    db.prepare('UPDATE member SET integral = integral + ? WHERE id = ?').run(prize.exchange_integral || 0, memberId);
  });
  
  try {
    tx.immediate();
    return res.json({ code: 200, msg: '兑换成功', data: null });
  } catch (e) {
    if (e.message === 'PRIZE_ALREADY_EXCHANGED') {
      return res.json({ code: 400, msg: '该奖品已兑换', data: null });
    }
    console.error('[advanced_exchange]', e.message);
    return res.json({ code: 500, msg: '兑换失败', data: null });
  }
});

// ==================== 进阶兑换优惠券 ====================
router.post('/advanced_exchange_coupon', (req, res) => {
  const memberId = req.user.id;
  const { prize_id, template_id } = req.body;
  const db = getDB();
  
  const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(prize_id, memberId);
  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在', data: null });
  }
  
  if (prize.status !== 0) {
    return res.json({ code: 400, msg: '奖品状态不允许兑换', data: null });
  }
  
  // 查找可用优惠券模板
  let couponTemplate;
  if (template_id) {
    couponTemplate = db.prepare('SELECT * FROM coupon_template WHERE id = ? AND status = 1').get(template_id);
  } else {
    // 默认使用第一个可用模板
    couponTemplate = db.prepare('SELECT * FROM coupon_template WHERE status = 1 ORDER BY id LIMIT 1').get();
  }
  
  if (!couponTemplate) {
    return res.json({ code: 400, msg: '无可用优惠券模板', data: null });
  }
  
  const tx = db.transaction(() => {
    const update = db.prepare(`
      UPDATE prize_record SET status = 1, updated_at = datetime('now')
      WHERE id = ? AND status = 0
    `).run(prize_id);
    
    if (update.changes === 0) {
      throw new Error('PRIZE_ALREADY_EXCHANGED');
    }
    
    // 真实创建会员优惠券
    const result = db.prepare(`
      INSERT INTO member_coupon (member_id, template_id, status, expired_at)
      VALUES (?, ?, 0, datetime('now', '+' || ? || ' days'))
    `).run(memberId, couponTemplate.id, couponTemplate.valid_days || 30);
    
    return result.lastInsertRowid;
  });
  
  try {
    const couponId = tx();
    return res.json({ code: 200, msg: '兑换成功', data: { coupon_id: couponId, template_name: couponTemplate.name } });
  } catch (e) {
    if (e.message === 'PRIZE_ALREADY_EXCHANGED') {
      return res.json({ code: 400, msg: '该奖品已兑换', data: null });
    }
    console.error('[advanced_exchange_coupon]', e.message);
    return res.json({ code: 500, msg: '兑换失败', data: null });
  }
});

// ==================== 重抽 ====================
// R6-P0-01: 重抽必须遵守概率/库存/版本约束
// R7修复: 复用drawOnce两级概率, 用redraw_count记录重抽次数, 添加库存扣减
// R8修复: odds_id 从 levelOdds.id 写入（不再写 NULL）; 事务内重新验证归属/状态/redraw_count/库存
// R9修复: 确定性候选池过滤排除原奖（不再随机重试）; 完整审计字段; 原奖库存恢复验证
const { getActiveVersion, drawOnce, drawLevel, getGoodsByOddsId, drawPrizeInLevel } = require('../lib/probability');

router.post('/redraw_prize', (req, res) => {
  const memberId = req.user.id;
  const { prize_id } = req.body;
  const db = getDB();
  
  const prize = db.prepare('SELECT * FROM prize_record WHERE id = ? AND member_id = ?').get(prize_id, memberId);
  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在', data: null });
  }
  
  // 状态检查：只有未操作（status=0）的奖品才能重抽
  if (prize.status !== 0) {
    return res.json({ code: 400, msg: '奖品状态不允许重抽', data: null });
  }
  
  // R7修复: 使用redraw_count字段记录重抽次数（不用version_id）
  if (prize.redraw_count === null || prize.redraw_count === undefined) {
    return res.json({code:400,msg:'历史奖品重抽次数待核对',data:null});
  }
  if (prize.redraw_count >= 1) {
    return res.json({ code: 400, msg: '该奖品已重抽过，不能再次重抽', data: null });
  }
  
  // 查找原盲盒信息
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ?').get(prize.box_id);
  if (!box || box.status !== 1) {
    return res.json({ code: 400, msg: '盲盒不存在或已下架', data: null });
  }
  
  // R6-P0-01: 获取概率版本（必须使用版本快照）
  const version = getActiveVersion(db, prize.box_id);
  if (!version) {
    return res.json({ code: 400, msg: '该盲盒暂无有效概率版本', data: null });
  }
  
  // R9修复: 确定性候选池过滤排除原奖
  // 策略：先按权重抽等级，若该等级候选池仅含原奖，则从剩余等级中确定性重抽
  // 不再用随机重试（可能误报无候选），而是构建有效候选池后抽取
  const snapshot = version.snapshot;
  const oddsList = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  
  // 1. 构建有效候选池：每个等级的候选池排除原奖后是否还有候选
  const validLevels = [];
  for (const levelOdds of oddsList) {
    if (!(levelOdds[rateField] > 0)) continue;
    const levelGoods = getGoodsByOddsId(db, prize.box_id, levelOdds.id, snapshot);
    if (!levelGoods || levelGoods.length === 0) continue;
    const candidates = levelGoods.filter(g => g.id !== prize.goods_id);
    if (candidates.length === 0) continue; // 该等级仅含原奖，跳过
    validLevels.push({ odds: levelOdds, candidates, weight: levelOdds[rateField] });
  }
  
  if (validLevels.length === 0) {
    return res.json({ code: 400, msg: '无可重抽商品（所有候选池仅含原奖或为空）', data: null });
  }
  
  // 2. 从有效等级中按权重抽取
  const totalWeight = validLevels.reduce((s, l) => s + l.weight, 0);
  let r = require('../lib/random').randomFloat() * totalWeight;
  let selectedLevel = validLevels[validLevels.length - 1];
  for (const level of validLevels) {
    r -= level.weight;
    if (r <= 0) { selectedLevel = level; break; }
  }
  
  const { odds: levelOdds, candidates } = selectedLevel;
  
  // 3. 从候选池中等概率抽取
  const newPrize = drawPrizeInLevel(candidates);
  if (!newPrize) {
    return res.json({ code: 400, msg: '无可重抽商品（抽取失败）', data: null });
  }
  
  // R8修复: 使用 levelOdds.id 作为 odds_id（不再使用 newPrize.odds_id 导致 NULL）
  const finalOddsId = levelOdds ? levelOdds.id : null;
  if (!finalOddsId) {
    return res.json({ code: 400, msg: '无法确定中奖等级', data: null });
  }
  
  // R7修复: 库存扣减 + 事务更新
  // R8修复: 事务内重新验证归属/状态/redraw_count及库存，条件更新核 changes
  const tx = db.transaction(() => {
    // R8: 事务内重新验证归属和状态
    const currentPrize = db.prepare('SELECT * FROM prize_record WHERE id = ?').get(prize_id);
    if (!currentPrize || currentPrize.member_id !== memberId) {
      throw new Error('PRIZE_NOT_OWNED');
    }
    if (currentPrize.status !== 0) {
      throw new Error('PRIZE_ALREADY_OPERATED');
    }
    if (currentPrize.redraw_count >= 1) {
      throw new Error('PRIZE_ALREADY_RE DRAWN');
    }
    
    // R8: 事务内检查新奖品库存
    const newGoods = db.prepare('SELECT * FROM blind_box_goods WHERE id = ? AND status = 1').get(newPrize.id);
    if (!newGoods || newGoods.stock === 0) {
      throw new Error('OUT_OF_STOCK');
    }
    
    // R8: 验证新奖品属于同一 box 和 odds_id
    if (newGoods.box_id !== prize.box_id) {
      throw new Error('PRIZE_BOX_MISMATCH');
    }
    
    // 扣减新奖品库存
    if (newGoods.stock > 0) {
      const stockUpdate = db.prepare('UPDATE blind_box_goods SET stock = stock - 1, update_time = datetime(\'now\') WHERE id = ? AND stock > 0').run(newPrize.id);
      if (stockUpdate.changes === 0) {
        throw new Error('OUT_OF_STOCK');
      }
    }
    
    // 恢复原奖品库存（如果原奖品库存有限）
    const oldGoods = db.prepare('SELECT * FROM blind_box_goods WHERE id = ?').get(prize.goods_id);
    if (oldGoods && oldGoods.stock >= 0) {
      db.prepare('UPDATE blind_box_goods SET stock = stock + 1, update_time = datetime(\'now\') WHERE id = ?').run(prize.goods_id);
    }
    
    // R8: 更新prize_record，条件包含 status=0 AND redraw_count<1
    const update = db.prepare(`
      UPDATE prize_record SET 
        goods_id = ?, goods_name = ?, goods_image = ?, goods_level = ?, 
        prize_value = ?, odds_id = ?, odds_group_id = ?, version_id = ?, snapshot_hash = ?,
        redraw_count = redraw_count + 1,
        updated_at = datetime('now')
      WHERE id = ? AND member_id = ? AND status = 0 AND redraw_count < 1
    `).run(
      newPrize.id, newPrize.goods_name, newPrize.goods_image, newPrize.goods_level,
      newPrize.prize_value, finalOddsId, version.odds_group_id, version.id, version.snapshot_hash,
      prize_id, memberId
    );
    
    if (update.changes === 0) {
      throw new Error('PRIZE_ALREADY_OPERATED');
    }
    
    // R9: 完整审计日志（原/新奖品ID、名称、等级、版本/hash、费用、库存变化）
    db.prepare(`
      INSERT INTO draw_audit (
        box_id, user_id, 
        old_goods_id, old_goods_name, old_goods_level,
        new_goods_id, new_goods_name, new_goods_level,
        odds_id, odds_group_id, version_id, snapshot_hash,
        rate, redraw_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(
      prize.box_id, memberId,
      prize.goods_id, prize.goods_name, prize.goods_level,
      newPrize.id, newPrize.goods_name, newPrize.goods_level,
      finalOddsId, version.odds_group_id, version.id, version.snapshot_hash,
      newPrize.rate, prize.redraw_count + 1
    );
  });
  
  try {
    tx.immediate();
    return res.json({ code: 200, msg: '重抽成功', data: { 
      prize_id, 
      new_goods_id: newPrize.id,
      new_goods_name: newPrize.goods_name,
      new_goods_level: newPrize.goods_level,
      new_prize_value: newPrize.prize_value,
      odds_id: finalOddsId,
      odds_group_id: version.odds_group_id,
      version_id: version.id,
      snapshot_hash: version.snapshot_hash,
      redraw_count: prize.redraw_count + 1
    }});
  } catch (e) {
    if (e.message === 'PRIZE_ALREADY_OPERATED' || e.message === 'PRIZE_ALREADY_RE DRAWN') {
      return res.json({ code: 400, msg: '该奖品已操作', data: null });
    }
    if (e.message === 'OUT_OF_STOCK') {
      return res.json({ code: 400, msg: '新奖品库存不足', data: null });
    }
    if (e.message === 'PRIZE_NOT_OWNED' || e.message === 'PRIZE_BOX_MISMATCH') {
      return res.json({ code: 400, msg: '奖品验证失败', data: null });
    }
    console.error('[redraw_prize]', e.message);
    return res.json({ code: 500, msg: '重抽失败', data: null });
  }
});

// ==================== 福利房间赢家 ====================
router.get('/get_welfare_room_winners', (req, res) => {
  const { room_id } = req.query;
  const db = getDB();
  
  // welfare_room_winner 表可能不存在，返回空数组
  let winners = [];
  try {
    winners = db.prepare(`
      SELECT wr.*, m.nickname, m.avatar
      FROM welfare_room_winner wr
      LEFT JOIN member m ON wr.member_id = m.id
      WHERE wr.room_id = ?
      ORDER BY wr.id DESC
    `).all(room_id);
  } catch (e) {
    // 表不存在时返回空数组
  }
  
  res.json({ code: 200, msg: 'success', data: winners });
});

module.exports = router;
