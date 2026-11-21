const express = require('express');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { positiveInteger, id: validateId, requestId: validateRequestId } = require('../lib/validate');
const { bodyHash, ensureTable: ensureIdemTable, findExisting: findIdem, saveResult: saveIdem } = require('../lib/idempotency');
const { getActiveVersion, getOrderVersion, drawOnce } = require('../lib/probability');
const { fromCents, toCents, multiplyMinor, currencyDecimals, convertMinor } = require('../lib/money');
const callbackHandler = require('../lib/callback-handler');

console.log('[order.js] Module loaded');

const router = express.Router();

ensureIdemTable(getDB());
const boxOrderContract=require('../lib/box-order-contract');
boxOrderContract.ensureSchema(getDB());
callbackHandler.ensureSchema(getDB());

// 从可信服务端 box 配置推导玩法类型，不信任客户端 play_type 作为唯一依据。
// box_type/type 数值 2 = 一番赏（yfs），6 = 爬塔（tower），3 = 对对碰（ring）。
function derivePlayType(box) {
  const rawType = box.box_type !== undefined && box.box_type !== null && box.box_type !== ''
    ? box.box_type : box.type;
  const numeric = Number(rawType);
  if (Number.isFinite(numeric)) {
    if (numeric === 2) return 'yfs';
    if (numeric === 6) return 'tower';
    if (numeric === 3) return 'ring';
    if (numeric === 1) return 'normal';
  }
  const s = String(rawType || '').trim().toLowerCase();
  if (s === 'yfs' || s === '2' || s === '2.0') return 'yfs';
  if (s === 'tower' || s === '6' || s === '6.0') return 'tower';
  if (s === 'ring' || s === '3' || s === '3.0') return 'ring';
  if (s === 'normal' || s === '1' || s === '1.0') return 'normal';
  return 'normal';
}

// 完整业务摘要：包含所有影响业务结果的关键参数，防止同 request_id 变参绕过。
function orderBusinessSummary(action, { boxId, count, playType, xiangNumber }) {
  return {
    action,
    box_id: boxId,
    buy_count: count,
    play_type: playType || 'normal',
    xiang_number: xiangNumber !== undefined && xiangNumber !== null ? xiangNumber : null,
  };
}

// ==================== 创建盲盒订单 ====================
function createOrder(req, res, options = {}) {
  const action = options.action || 'create_order';
  const clientPlayType = req.body.play_type;
  if(clientPlayType!==undefined && clientPlayType!=='normal' && clientPlayType!=='yfs' && clientPlayType!=='tower' && clientPlayType!=='ring'){
    return res.json({code:501,msg:'该专用玩法尚未实现，未创建普通盲盒订单或扣款',data:null});
  }
  const { box_id, buy_count = 1, request_id, xiang_number } = req.body;
  const memberId = req.user.id;
  const db = getDB();

  const countCheck = positiveInteger(buy_count);
  if (!countCheck.valid) {
    return res.json({ code: 400, msg: `数量不合法: ${countCheck.error}`, data: null });
  }
  const count = countCheck.value;

  const boxIdCheck = validateId(box_id);
  if (!boxIdCheck.valid) {
    return res.json({ code: 400, msg: '盲盒ID不合法', data: null });
  }
  const boxId = boxIdCheck.value;

  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(boxId);
  if (!box) {
    return res.json({ code: 404, msg: '盲盒不存在或已下架', data: null });
  }

  // 服务端可信玩法类型：客户端 play_type 只允许 normal/yfs/tower/ring，且必须与服务端一致。
  const serverPlayType = derivePlayType(box);
  let playType = serverPlayType;
  if (clientPlayType !== undefined && clientPlayType !== serverPlayType) {
    // 客户端声明与服务端配置不一致时，以服务端为准；若服务端为 yfs 而客户端声明 normal，仍按 yfs 校验锁。
    playType = serverPlayType;
  }
  // 专用玩法（tower/ring 等）尚未实现专用结算，明确拒绝，不创建普通订单。
  if (playType === 'tower' || playType === 'ring') {
    return res.json({code:501,msg:'该专用玩法尚未实现，未创建普通盲盒订单或扣款',data:null});
  }

  // 幂等处理：完整业务摘要（含 play_type / xiang_number）
  let requestId = null;
  if (request_id !== undefined && request_id !== null) {
    const ridCheck = validateRequestId(request_id);
    if (!ridCheck.valid) {
      return res.json({ code: 400, msg: 'request_id 不合法', data: null });
    }
    requestId = ridCheck.value;

    const summary = orderBusinessSummary(action, { boxId, count, playType, xiangNumber: xiang_number });
    const hash = bodyHash(action, summary);
    const existing = findIdem(db, memberId, action, requestId);
    if (existing) {
      if (existing.body_hash !== hash) {
        return res.json({ code: 409, msg: 'request_id 已存在但请求内容不同', data: null });
      }
      return res.json({ code: 200, msg: '订单已存在', data: JSON.parse(existing.result_json || '{}') });
    }
  }

  const user = db.prepare('SELECT balance, currency_code FROM member WHERE id = ?').get(memberId);
  if (!user) {
    return res.json({ code: 404, msg: '用户不存在', data: null });
  }
  
  // 批次 R3-P1-01：付款前验证版本可售性
  // 获取生效概率版本
  const version = getActiveVersion(db, boxId);
  if (!version) {
    return res.json({ code: 400, msg: '该盲盒暂无可售概率版本', data: null });
  }

  // 验证版本内所有等级都有有效奖品（避免 BOX46 问题）
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';
  const validOdds = odds.filter(o => (o[rateField] || 0) > 0);
  
  for (const levelOdds of validOdds) {
    const levelGoods = db.prepare(`
      SELECT * FROM blind_box_goods
      WHERE box_id = ? AND odds_id = ? AND status = 1 AND rate > 0
    `).all(boxId, levelOdds.id);
    
    if (!levelGoods.length) {
      return res.json({ code: 400, msg: `等级 ${levelOdds.name || levelOdds.id} 无有效奖品，该盲盒暂不可售`, data: null });
    }
    
    // 验证库存策略：至少有一个奖品有库存（无限或正库存）
    const hasStock = levelGoods.some(g => g.stock === -1 || g.stock > 0);
    if (!hasStock) {
      return res.json({ code: 400, msg: `等级 ${levelOdds.title || levelOdds.id} 奖品库存不足，该盲盒暂不可售`, data: null });
    }
  }

  // 数据库金额是该币种最小单位的整数，不按固定“分”解释。
  // 会员币种由 member.currency_code 决定；未配置时兼容旧数据使用 CNY。
  const currency = typeof user.currency_code === 'string' && /^[A-Z]{3}$/.test(user.currency_code.trim().toUpperCase())
    ? user.currency_code.trim().toUpperCase()
    : 'CNY';
  // blind_box.price 以 CNY 分（旧最小单位）存储；按会员币种小数位换算为最小单位整数。
  // 从 currency_rate 表读取实际汇率；缺有效汇率时明确拒绝，不默认 1:1。
  const priceCnyMinor = Number(box.price);
  if(!Number.isSafeInteger(priceCnyMinor) || priceCnyMinor<=0){
    return res.json({code:400,msg:'盲盒价格配置不合法',data:null});
  }
  let unitPriceCents;
  let rateSnapshot={from:'CNY',to:currency,rate:1,source:'same_currency'};
  if (currency === 'CNY') {
    unitPriceCents = priceCnyMinor;
  } else {
    const rateRow = db.prepare('SELECT * FROM currency_rate WHERE from_code = ? AND to_code = ?').get('CNY', currency);
    if (!rateRow || typeof rateRow.rate !== 'number' || !isFinite(rateRow.rate) || rateRow.rate <= 0) {
      return res.json({ code: 400, msg: `币种 ${currency} 缺少有效汇率，无法下单`, data: null });
    }
    unitPriceCents = convertMinor(priceCnyMinor, rateRow.rate, 'CNY', currency);
    rateSnapshot={from:'CNY',to:currency,rate:rateRow.rate,source:'currency_rate',record_id:rateRow.id};
  }
  if(!Number.isSafeInteger(unitPriceCents) || unitPriceCents<=0 || !Number.isSafeInteger(unitPriceCents*count) || !Number.isSafeInteger(priceCnyMinor*count)){
    return res.json({code:400,msg:'结算金额不合法',data:null});
  }
  const totalPriceCents = multiplyMinor(unitPriceCents, count);
  const userBalanceCents = Math.round(user.balance);

  // 批次 C：事务内包含幂等记录写入；扣款、订单、流水和幂等记录必须同事务。
  const businessSummary = orderBusinessSummary(action, { boxId, count, playType, xiangNumber: xiang_number });
  const businessHash = bodyHash(action, businessSummary);
  const tx = db.transaction(() => {
    if (requestId) {
      const replay=findIdem(db,memberId,action,requestId);
      if (replay) {
        if (replay.body_hash!==businessHash) throw new Error('REQUEST_CONFLICT');
        return JSON.parse(replay.result_json || '{}');
      }
    }
    // 事务内重读币种与余额，避免并发期间主体配置变化造成单位错配。
    const currentMember = db.prepare('SELECT balance, currency_code FROM member WHERE id = ?').get(memberId);
    if (!currentMember) throw new Error('USER_NOT_FOUND');
    const currentCurrency = typeof currentMember.currency_code === 'string' && /^[A-Z]{3}$/.test(currentMember.currency_code.trim().toUpperCase())
      ? currentMember.currency_code.trim().toUpperCase()
      : 'CNY';
    if (currentCurrency !== currency) throw new Error('CURRENCY_CHANGED');

    // 一番赏箱号校验：服务端 box 配置为 yfs 时必须校验箱号被当前会员锁定，
    // 不信任客户端 play_type，防止省略/伪造 play_type 绕过锁箱。
    let yfsXiangNum = null;
    if (playType === 'yfs') {
      const xfs = require('../lib/yfs-xiang');
      xfs.ensureSchema(db);
      const xiangNum = Number(xiang_number);
      if (!Number.isSafeInteger(xiangNum) || xiangNum <= 0) {
        throw new Error('XIANG_NUMBER_INVALID');
      }
      const xiangRow = db.prepare('SELECT * FROM blind_box_xiang WHERE blind_box_id=? AND xiang_number=?').get(boxId, xiangNum);
      if (!xiangRow) throw new Error('XIANG_NOT_FOUND');
      if (xiangRow.status !== 1 || xiangRow.locked_by !== memberId) {
        throw new Error('XIANG_NOT_LOCKED_BY_MEMBER');
      }
      yfsXiangNum = xiangNum;
    }

    // 条件更新余额（最小单位整数）
    const balanceUpdate = db.prepare(`
      UPDATE member SET balance = balance - ? WHERE id = ? AND balance >= ?
    `).run(totalPriceCents, memberId, totalPriceCents);
    if (balanceUpdate.changes === 0) {
      throw new Error('INSUFFICIENT_BALANCE');
    }

    const orderNo = 'ORD' + Date.now() + crypto.randomBytes(3).toString('hex').toUpperCase();

    // 一番赏购买成功后释放箱号锁定（open 组合操作通过 options.releaseXiang=false 保留锁定）
    if (yfsXiangNum !== null && options.releaseXiang !== false) {
      db.prepare("UPDATE blind_box_xiang SET status=0, locked_by=NULL, locked_at=NULL WHERE blind_box_id=? AND xiang_number=? AND locked_by=?")
        .run(boxId, yfsXiangNum, memberId);
    }

    db.prepare(`
      INSERT INTO blind_box_order (
        order_no, member_id, box_id, buy_count, unit_price, total_price,
        pay_type, status, version_id, request_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'balance', 1, ?, ?)
    `).run(orderNo, memberId, boxId, count, unitPriceCents, totalPriceCents, version.id, requestId);
    db.prepare(`INSERT INTO blind_box_order_contract(order_no,member_id,currency,unit_price_minor,total_minor,source_currency,source_unit_minor,source_total_minor,rate_snapshot,rounding_rule)
      VALUES(?,?,?,?,?,'CNY',?,?,?,?)`).run(orderNo,memberId,currency,unitPriceCents,totalPriceCents,priceCnyMinor,priceCnyMinor*count,JSON.stringify(rateSnapshot),'round_each_unit_to_currency_minor_then_multiply');

    const afterBalCents = Math.round(currentMember.balance) - totalPriceCents;
    db.prepare(`
      INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no)
      VALUES (?, 'draw', ?, ?, ?, '盲盒抽取', ?)
    `).run(memberId, -totalPriceCents, Math.round(currentMember.balance), afterBalCents, orderNo);

    // R15-P1-02: 同事务写归因 outbox（由真实盲盒订单事件触发）
    const orderId = db.prepare('SELECT id FROM blind_box_order WHERE order_no=?').get(orderNo)?.id;
    if (orderId) {
      callbackHandler.createAttributionEvent(db, 'blind_box_order_created', orderId, orderNo, memberId, {
        order_id: orderId,
        order_no: orderNo,
        box_id: boxId,
        buy_count: count,
        amount_minor: totalPriceCents,
        currency,
        play_type: playType || 'normal',
        timestamp: new Date().toISOString(),
      });
    }

    // 幂等记录在事务内写入（返回元单位用于显示）
    const result = {
      order_no: orderNo,
      total_price: fromCents(totalPriceCents, currency),
      total_price_cents: totalPriceCents,
      currency,
      currency_decimals: currencyDecimals(currency),
      version_id: version.id,
      snapshot_hash: version.snapshot_hash,
      amount_unit:'minor',
      amount_contract_version:2,
      play_type: playType,
      xiang_number: yfsXiangNum,
    };
    if (requestId) {
      saveIdem(db, memberId, action, requestId, businessHash, result);
    }

    return result;
  });

  try {
    const result = tx.immediate();
    return res.json({ code: 200, msg: '订单创建成功', data: result });
  } catch (e) {
    if (e.message === 'REQUEST_CONFLICT') return res.json({code:409,msg:'request_id已存在但请求内容不同',data:null});
    if (e.message === 'INSUFFICIENT_BALANCE') {
      return res.json({ code: 400, msg: '余额不足', data: null });
    }
    if (e.message === 'USER_NOT_FOUND') {
      return res.json({ code: 404, msg: '用户不存在', data: null });
    }
    if (e.message === 'CURRENCY_CHANGED') {
      return res.json({ code: 409, msg: '账户币种已变化，请重试', data: null });
    }
    if (e.message === 'NO_ACTIVE_VERSION') {
      return res.json({ code: 500, msg: '该盲盒暂无有效概率版本', data: null });
    }
    if (e.message === 'XIANG_NUMBER_INVALID') {
      return res.json({ code: 400, msg: '箱号不合法', data: null });
    }
    if (e.message === 'XIANG_NOT_FOUND') {
      return res.json({ code: 404, msg: '箱号不存在', data: null });
    }
    if (e.message === 'XIANG_NOT_LOCKED_BY_MEMBER') {
      return res.json({ code: 409, msg: '箱号未被当前会员锁定，无法购买', data: null });
    }
    console.error('[createOrder]', e.message);
    return res.json({ code: 500, msg: '订单创建失败', data: null });
  }
}
router.post('/create', (req, res) => createOrder(req, res));

// ==================== 开盒（抽奖）====================
function drawOrder(req, res) {
  const { order_no } = req.body;
  const memberId = req.user.id;
  const db = getDB();

  if (!order_no || typeof order_no !== 'string') {
    return res.json({ code: 400, msg: '缺少订单号', data: null });
  }

  const requestId = `draw:${order_no}`;
  const existingDraw = findIdem(db, memberId, 'draw', requestId);
  if (existingDraw) {
    return res.json({ code: 200, msg: '已开盒', data: JSON.parse(existingDraw.result_json || '{}') });
  }

  const order = db.prepare(`
    SELECT * FROM blind_box_order WHERE order_no = ? AND member_id = ?
  `).get(order_no, memberId);

  if (!order) {
    return res.json({ code: 404, msg: '订单不存在', data: null });
  }

  if (order.status !== 1) {
    const replay=findIdem(db,memberId,'draw',requestId);
    if(replay)return res.json({code:200,msg:'已开盒',data:JSON.parse(replay.result_json || '{}')});
    return res.json({ code: 400, msg: '订单状态不允许开盒', data: null });
  }

  const version = getOrderVersion(db, order);
  if (!version) {
    return res.json({ code: 500, msg: '订单无有效概率版本', data: null });
  }

  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';

  // 批次 B：验证所有等级都有有效奖品
  const validLevels = odds.filter(o => (o[rateField] || 0) > 0);
  if (!validLevels.length) {
    return res.json({ code: 500, msg: '概率配置异常：无有效等级', data: null });
  }

  for (const level of validLevels) {
    const goods = db.prepare(`
      SELECT COUNT(*) c FROM blind_box_goods
      WHERE box_id = ? AND odds_id = ? AND status = 1 AND rate > 0
    `).get(order.box_id, level.id);
    if (!goods.c) {
      return res.json({ code: 500, msg: `等级 ${level.title || level.id} 无有效奖品，该盲盒暂不可售`, data: null });
    }
  }

  // 批次 C：开奖事务包含幂等记录
  const tx = db.transaction(() => {
    const replay=findIdem(db,memberId,'draw',requestId);
    if(replay)return JSON.parse(replay.result_json || '{}');
    const current=db.prepare('SELECT status FROM blind_box_order WHERE order_no=? AND member_id=?').get(order_no,memberId);
    if(!current || current.status!==1)throw new Error('ORDER_ALREADY_DRAWN');
    const prizes = [];

    for (let i = 0; i < order.buy_count; i++) {
      const result = drawOnce(db, order.box_id, version);
      if (!result) {
        throw new Error('NO_VALID_PRIZE');
      }

      const { prize, odds: levelOdds, weight } = result;
      // Reserve each selected item before the next draw reads remaining stock.
      // This write rolls back with the entire draw on any later failure.
      if (prize.stock !== -1) {
        const reserved = db.prepare('UPDATE blind_box_goods SET stock=stock-1 WHERE id=? AND stock>0').run(prize.id);
        if (!reserved.changes) throw new Error('STOCK_EMPTY');
      }


      const prizeInfo = db.prepare(`
        INSERT INTO prize_record (
          order_no, member_id, box_id, goods_id, goods_name, goods_image,
          goods_level, prize_value, status, version_id, odds_id, odds_group_id,
          snapshot_hash, rate_at_draw, redraw_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0)
      `).run(
        order_no, memberId, order.box_id, prize.id, prize.goods_name,
        prize.goods_image || prize.image, prize.goods_level, prize.prize_value,
        version.id, levelOdds.id, version.odds_group_id, version.snapshot_hash, weight
      );

      prizes.push({
        id: prizeInfo.lastInsertRowid,
        goods_name: prize.goods_name,
        goods_image: prize.goods_image || prize.image,
        goods_level: prize.goods_level,
        prize_value: prize.prize_value,
        odds_id: levelOdds.id,
        odds_group_id: version.odds_group_id,
      });
    }

    // 条件更新订单状态（changes 检查）
    const orderUpdate = db.prepare(`
      UPDATE blind_box_order SET status = 2, drawn_at = datetime('now') WHERE order_no = ? AND status = 1
    `).run(order_no);
    if (orderUpdate.changes === 0) {
      throw new Error('ORDER_ALREADY_DRAWN');
    }

    db.prepare(`
      UPDATE blind_box SET sales_count = sales_count + ? WHERE id = ?
    `).run(order.buy_count, order.box_id);

    const result = { prizes };
    // 幂等记录在事务内写入
    saveIdem(db, memberId, 'draw', requestId, bodyHash('draw', { order_no }), result);

    return result;
  });

  try {
    const result = tx.immediate();
    return res.json({ code: 200, msg: '开盒成功', data: result });
  } catch (e) {
    if (e.message === 'NO_VALID_PRIZE') {
      return res.json({ code: 500, msg: '概率配置异常', data: null });
    }
    if (e.message === 'ORDER_ALREADY_DRAWN') {
      return res.json({ code: 400, msg: '订单已开盒', data: null });
    }
    if (e.message === 'STOCK_EMPTY') {
      return res.json({ code: 400, msg: '奖品库存不足', data: null });
    }
    if (e.message === 'STOCK_UPDATE_FAILED') {
      return res.json({ code: 400, msg: '库存扣减失败', data: null });
    }
    if (e.message === 'PRIZE_RECORD_NOT_FOUND' || e.message === 'GOODS_NOT_FOUND') {
      return res.json({ code: 500, msg: '数据异常', data: null });
    }
    console.error('[draw]', e.message);
    return res.json({ code: 500, msg: '开盒失败', data: null });
  }
}
router.post('/draw', drawOrder);

// ==================== 我的订单 ====================
router.get('/my_orders', (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  const db = getDB();
  const list = db.prepare(`
    SELECT o.*, b.name as box_name, b.cover_image
    FROM blind_box_order o
    LEFT JOIN blind_box b ON o.box_id = b.id
    WHERE o.member_id = ?
    ORDER BY o.created_at DESC
    LIMIT ? OFFSET ?
  `).all(req.user.id, limit, offset);

  const count = db.prepare('SELECT COUNT(*) c FROM blind_box_order WHERE member_id = ?').get(req.user.id).c;

  res.json({ code: 200, data: { list:boxOrderContract.projectMany(db,list), total: count } });
});

// ==================== 兑换奖品为积分 ====================
router.post('/prize_exchange', (req, res) => {
  const { prize_id } = req.body;
  const memberId = req.user.id;
  const db = getDB();

  const pidCheck = validateId(prize_id);
  if (!pidCheck.valid) {
    return res.json({ code: 400, msg: '奖品ID不合法', data: null });
  }

  const prize = db.prepare(`
    SELECT * FROM prize_record WHERE id = ? AND member_id = ?
  `).get(pidCheck.value, memberId);

  if (!prize) {
    return res.json({ code: 404, msg: '奖品不存在', data: null });
  }

  if (prize.status !== 0) {
    return res.json({ code: 400, msg: '该奖品不可兑换', data: null });
  }

  // R4-P1-10: prize_value 已经是分，直接计算积分（10分=1积分）
  const exchangeIntegral = Math.floor(Math.round(prize.prize_value) / 10);

  // 批次 C：changes 检查 + 事务
  const tx = db.transaction(() => {
    const update = db.prepare(`
      UPDATE prize_record SET status = 1, exchange_integral = ?, updated_at = datetime('now')
      WHERE id = ? AND status = 0
    `).run(exchangeIntegral, pidCheck.value);

    if (update.changes === 0) {
      throw new Error('PRIZE_ALREADY_EXCHANGED');
    }

    db.prepare(`
      UPDATE member SET integral = integral + ? WHERE id = ?
    `).run(exchangeIntegral, memberId);
  });

  try {
    tx();
    return res.json({ code: 200, msg: '兑换成功', data: { exchange_integral: exchangeIntegral } });
  } catch (e) {
    if (e.message === 'PRIZE_ALREADY_EXCHANGED') {
      return res.json({ code: 400, msg: '该奖品已兑换', data: null });
    }
    console.error('[prize_exchange]', e.message);
    return res.json({ code: 500, msg: '兑换失败', data: null });
  }
});

module.exports = router;
module.exports.handlers = { createOrder, drawOrder };
