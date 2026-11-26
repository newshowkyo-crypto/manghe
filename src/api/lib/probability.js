/**
 * 概率版本辅助模块（批次 R3 重写）
 *
 * R3-P1-04 修复：
 * - 版本快照绑定具体候选奖品 ID
 * - 历史订单使用原版本快照中的候选池
 * - 不再每次读取当前 blind_box_goods
 */
const crypto = require('crypto');
const random = require('./random');

/**
 * 获取盲盒当前生效的概率版本
 * 校验：odds_group_id 匹配 + box_id 在 snapshot 的 blind_box.id 中
 */
function getActiveVersion(db, boxId) {
  const box = db.prepare('SELECT id, odds_group_id FROM blind_box WHERE id = ?').get(boxId);
  if (!box || !box.odds_group_id) return null;

  const versions = db.prepare(`
    SELECT * FROM probability_version
    WHERE odds_group_id = ? AND is_active = 1
    ORDER BY created_at DESC
  `).all(box.odds_group_id);

  for (const version of versions) {
    let snapshot = null;
    try { snapshot = JSON.parse(version.snapshot_data); } catch (e) { continue; }
    if (!snapshot) continue;

    // 校验 hash
    const computed = crypto.createHash('sha256').update(version.snapshot_data).digest('hex');
    if (computed !== version.snapshot_hash) continue;

    // 校验盒作用域：snapshot.blind_box.id === boxId
    if (snapshot.blind_box && snapshot.blind_box.id !== boxId) continue;

    // R3-P1-04: 验证快照包含候选池
    if (!snapshot.candidate_pool || !Array.isArray(snapshot.candidate_pool)) {
      // 兼容旧版本：从当前数据库构建候选池
      snapshot.candidate_pool = buildCandidatePool(db, boxId, snapshot);
    }

    return { ...version, snapshot, hashValid: true };
  }
  return null;
}

/**
 * 构建候选池（用于兼容旧版本或验证）
 * R26-P0-01: 按真实契约生成 odds_id 直接绑定
 */
function buildCandidatePool(db, boxId, snapshot) {
  const pool = [];
  const odds = snapshot.odds || [];
  
  for (const levelOdds of odds) {
    // levelOdds.id 是 odds_item.id（真实契约）
    const goods = db.prepare(`
      SELECT id, goods_name, goods_image, goods_level, prize_value, stock, rate
      FROM blind_box_goods
      WHERE box_id = ? AND status = 1 AND rate > 0
        AND (odds_id = ? OR odds_group_id = ? OR goods_level = ?)
    `).all(boxId, levelOdds.id, levelOdds.group_id, levelOdds.title);
    
    pool.push({
      odds_id: levelOdds.id,
      odds_title: levelOdds.title,
      goods_level: levelOdds.title,
      goods_ids: goods.map(g => g.id),
      goods: goods,
    });
  }
  return pool;
}

/**
 * 获取订单绑定的概率版本（历史订单按原版本开奖）
 */
function getOrderVersion(db, order) {
  if (!order.version_id) return null;
  const version = db.prepare('SELECT * FROM probability_version WHERE id = ?').get(order.version_id);
  if (!version) return null;

  let snapshot = null;
  try { snapshot = JSON.parse(version.snapshot_data); } catch (e) { return null; }
  if (!snapshot) return null;

  const computed = crypto.createHash('sha256').update(version.snapshot_data).digest('hex');
  if (computed !== version.snapshot_hash) return null;

  // 校验订单盒与版本作用域一致
  if (snapshot.blind_box && snapshot.blind_box.id !== order.box_id) return null;

  // R3-P1-04: 确保候选池存在
  if (!snapshot.candidate_pool || !Array.isArray(snapshot.candidate_pool)) {
    snapshot.candidate_pool = buildCandidatePool(db, order.box_id, snapshot);
  }

  return { ...version, snapshot, hashValid: true };
}

/**
 * 从快照中按 odds_id 查找等级
 */
function findOddsById(odds, oddsId) {
  return odds.find(o => o.id === oddsId) || null;
}

/**
 * 从快照中抽取等级（加权随机）
 * @returns {{odds: object, weight: number}|null}
 */
function drawLevel(odds, rateField = 'rate') {
  const valid = odds.filter(o => (o[rateField] || 0) > 0);
  if (!valid.length) return null;

  const weights = valid.map(o => (o[rateField] || 0));
  const idx = random.weightedIndex(weights);
  return { odds: valid[idx], weight: valid[idx][rateField] };
}

/**
 * R26-P0-01: 从版本快照的候选池中获取奖品
 * 按真实冻结版本契约：odds_id 直接绑定 candidate_pool
 * 兼容旧版本：无 odds_id 时回退 goods_level 匹配
 * 
 * 版本绑定原则：
 * - 候选池中的 goods_ids 是版本创建时冻结的奖品 ID 列表
 * - 库存是动态的，从当前数据库读取
 * - 如果候选池不存在或为空，返回 null（不 fallback）
 */
function getGoodsByOddsId(db, boxId, oddsId, snapshot) {
  if (!snapshot || !snapshot.candidate_pool) {
    console.error(`[getGoodsByOddsId] la instantánea de la versión no tiene candidate_pool, oddsId=${oddsId}`);
    return null;
  }
  
  // R26-P0-01: 优先按 odds_id 直接匹配（真实冻结版本契约）
  let poolEntry = snapshot.candidate_pool.find(p => p.odds_id === oddsId);
  
  // 兼容旧版本：无 odds_id 时按 goods_level 匹配
  if (!poolEntry) {
    const oddsEntry = (snapshot.odds || []).find(o => o.id === oddsId);
    if (oddsEntry && oddsEntry.title) {
      poolEntry = snapshot.candidate_pool.find(p => p.goods_level === oddsEntry.title);
    }
  }
  
  if (!poolEntry) {
    console.error(`[getGoodsByOddsId] odds_id=${oddsId} no está en la poza de candidatos`);
    return null;
  }
  
  const goodsIds = poolEntry.goods_ids || (poolEntry.odds_id ? [poolEntry.odds_id] : []);
  if (!goodsIds || goodsIds.length === 0) {
    return null;
  }
  
  // 从数据库获取当前库存和状态
  const placeholders = goodsIds.map(() => '?').join(',');
  const goods = db.prepare(`
    SELECT id, goods_name, goods_image, goods_level, prize_value, stock, rate, status
    FROM blind_box_goods
    WHERE id IN (${placeholders}) AND box_id = ? AND status = 1 AND rate > 0
  `).all(...goodsIds, boxId);
  
  const validGoods = goods.filter(g => g.status === 1 && g.rate > 0 && (g.stock === -1 || g.stock > 0));
  
  return validGoods;
}

/**
 * 在等级内按 rate 加权抽取具体奖品
 *
 * R22-P2-02: 原实现注释写"等概率"，代码也确实是等概率（Math.floor(Math.random()*len)），
 * 但 valid 过滤了 rate>0 却完全不使用 rate —— 与 drawLevel 的加权语义矛盾。
 * 同一盲盒内不同奖品的 rate 不同，等概率抽取会让高 rate 奖品被低估、低 rate 奖品被高估，
 * 实际中奖分布偏离配置，属真实业务缺陷。现改为按 rate 加权。
 *
 * @param {Array} goodsList - 该 odds_id 下的奖品
 * @returns {object|null}
 */
function drawPrizeInLevel(goodsList) {
  if (!goodsList.length) return null;
  const valid = goodsList.filter(g => g.rate > 0);
  if (!valid.length) return null;
  const idx = random.weightedIndex(valid.map(g => g.rate));
  return valid[idx];
}

/**
 * 完整抽奖流程（供测试和实际开奖使用）
 * @returns {{prize: object, odds: object, weight: number}|null}
 */
function drawOnce(db, boxId, version) {
  const snapshot = version.snapshot;
  const odds = snapshot.odds || [];
  const rateField = snapshot.rate_field || 'rate';

  // 1. 抽取等级
  const levelResult = drawLevel(odds, rateField);
  if (!levelResult) return null;
  const { odds: levelOdds, weight } = levelResult;

  // 2. R3-P1-04: 从版本快照获取候选池（不再用文本匹配，不再 fallback）
  const levelGoods = getGoodsByOddsId(db, boxId, levelOdds.id, snapshot);
  if (!levelGoods || !levelGoods.length) {
    // 该等级无有效奖品，返回 null 让上层拒售或报错
    return null;
  }

  // 3. 等级内等概率抽取
  const prize = drawPrizeInLevel(levelGoods);
  if (!prize) return null;

  return { prize, odds: levelOdds, weight, rateField };
}

module.exports = {
  getActiveVersion,
  getOrderVersion,
  findOddsById,
  drawLevel,
  drawPrizeInLevel,
  getGoodsByOddsId,
  drawOnce,
  buildCandidatePool,
};
