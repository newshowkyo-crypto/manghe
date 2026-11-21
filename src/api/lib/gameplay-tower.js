/**
 * 爬塔（pata/tower）专用玩法本地实现。
 *
 * 原依据：blind_box.tower_play_mode / total_box_count；tower_level 表
 * (level_no, prob_up, prob_same, prob_down, consecutive_up_bonus,
 *  consecutive_up_threshold, drop_safety_enabled, drop_safety_count,
 *  hidden_prize_goods_id, reward_type, reward_id, reward_qty)；
 * H5 pages-home-pt-index / pt-details / pt-ranking 的调用契约。
 *
 * 服务端规则：每层有 prob_up/prob_same/prob_down 概率；连升达阈值触发
 * consecutive_up_bonus；drop_safety 开启时连续降级达阈值强制不降级；
 * 隐藏奖品在特定层触发。所有状态变更在 IMMEDIATE 事务内完成并写审计。
 */
function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }
const random = require('./random');

const DEFAULT_DROP_SAFETY_COUNT = 3;
const DEFAULT_CONSECUTIVE_UP_THRESHOLD = 3;

function ensureSchema(db) {
  // R15-P0-02: 主键改为 (member_id, box_id) 复合主键，支持多塔
  const cols = new Set(db.prepare('PRAGMA table_info(tower_member_progress)').all().map(c => c.name));
  if (cols.size && !cols.has('box_id')) {
    db.exec('ALTER TABLE tower_member_progress ADD COLUMN box_id INTEGER NOT NULL DEFAULT 0');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS tower_member_progress (
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      current_level INTEGER NOT NULL DEFAULT 1,
      best_level INTEGER NOT NULL DEFAULT 1,
      challenge_count INTEGER NOT NULL DEFAULT 0,
      consecutive_up INTEGER NOT NULL DEFAULT 0,
      consecutive_down INTEGER NOT NULL DEFAULT 0,
      total_wins INTEGER NOT NULL DEFAULT 0,
      total_losses INTEGER NOT NULL DEFAULT 0,
      last_result TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (member_id, box_id)
    );
    CREATE TABLE IF NOT EXISTS tower_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      from_level INTEGER NOT NULL,
      to_level INTEGER NOT NULL,
      result TEXT NOT NULL,
      consecutive_up INTEGER NOT NULL DEFAULT 0,
      consecutive_down INTEGER NOT NULL DEFAULT 0,
      drop_safety_triggered INTEGER NOT NULL DEFAULT 0,
      hidden_prize_triggered INTEGER NOT NULL DEFAULT 0,
      reward_type TEXT,
      reward_id INTEGER,
      reward_qty INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tower_progress_box ON tower_member_progress(box_id);
    CREATE INDEX IF NOT EXISTS idx_tower_event_member ON tower_event(member_id, box_id);
    CREATE TABLE IF NOT EXISTS tower_reward_record (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      box_id INTEGER NOT NULL,
      level_no INTEGER NOT NULL,
      reward_type TEXT NOT NULL,
      reward_id INTEGER,
      reward_qty INTEGER NOT NULL DEFAULT 1,
      goods_id INTEGER,
      goods_name TEXT,
      status INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_tower_reward_member ON tower_reward_record(member_id, box_id);
  `);
  // R15-P0-02: 迁移旧表主键（如果存在旧主键）
  const pkInfo = db.prepare('PRAGMA table_info(tower_member_progress)').all();
  const pkCols = pkInfo.filter(c => c.pk > 0).map(c => c.name);
  if (pkCols.length === 1 && pkCols[0] === 'member_id') {
    // 需要重建表以支持复合主键
    db.exec(`
      CREATE TABLE IF NOT EXISTS tower_member_progress_new (
        member_id INTEGER NOT NULL,
        box_id INTEGER NOT NULL,
        current_level INTEGER NOT NULL DEFAULT 1,
        best_level INTEGER NOT NULL DEFAULT 1,
        challenge_count INTEGER NOT NULL DEFAULT 0,
        consecutive_up INTEGER NOT NULL DEFAULT 0,
        consecutive_down INTEGER NOT NULL DEFAULT 0,
        total_wins INTEGER NOT NULL DEFAULT 0,
        total_losses INTEGER NOT NULL DEFAULT 0,
        last_result TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (member_id, box_id)
      );
      INSERT OR IGNORE INTO tower_member_progress_new SELECT * FROM tower_member_progress;
      DROP TABLE tower_member_progress;
      ALTER TABLE tower_member_progress_new RENAME TO tower_member_progress;
      CREATE INDEX IF NOT EXISTS idx_tower_progress_box ON tower_member_progress(box_id);
    `);
  }
}

function getProgress(db, memberId, boxId) {
  return db.prepare('SELECT * FROM tower_member_progress WHERE member_id=? AND box_id=?').get(memberId, boxId);
}

function getLevels(db, boxId) {
  return db.prepare('SELECT * FROM tower_level WHERE blind_box_id=? ORDER BY level_no ASC').all(boxId);
}

function getMaxLevel(db, boxId) {
  const row = db.prepare('SELECT MAX(level_no) as max_level FROM tower_level WHERE blind_box_id=?').get(boxId);
  return row?.max_level ?? 0;
}

function getConfig(db) {
  const row = db.prepare("SELECT value FROM sys_config WHERE key='pata_config'").get();
  if (!row?.value) return {};
  try { return JSON.parse(row.value); } catch { return {}; }
}

/**
 * 获取爬塔配置（pata_config 端点）。
 * 返回层级列表 + 全局配置 + 当前会员进度。
 */
function getConfigDetail(db, memberId, boxId) {
  const config = getConfig(db);
  const levels = boxId ? getLevels(db, boxId) : db.prepare('SELECT * FROM tower_level ORDER BY level_no ASC').all();
  const progress = memberId && boxId ? getProgress(db, memberId, boxId) : null;
  const maxLevel = boxId ? getMaxLevel(db, boxId) : db.prepare('SELECT MAX(level_no) as m FROM tower_level').get()?.m ?? 0;
  return {
    config,
    levels,
    max_level: maxLevel,
    progress: progress ? {
      current_level: progress.current_level,
      best_level: progress.best_level,
      challenge_count: progress.challenge_count,
      consecutive_up: progress.consecutive_up,
      consecutive_down: progress.consecutive_down,
      total_wins: progress.total_wins,
      total_losses: progress.total_losses,
      last_result: progress.last_result,
    } : null,
  };
}

/**
 * 获取指定层级详情（pata_level_detail 端点）。
 */
function getLevelDetail(db, level) {
  const levelNo = Number(level);
  if (!Number.isInteger(levelNo) || levelNo < 1) fail(400, '层级不合法');
  const row = db.prepare('SELECT * FROM tower_level WHERE level_no=? ORDER BY id DESC LIMIT 1').get(levelNo);
  if (!row) fail(404, '层级不存在');
  return row;
}

/**
 * 爬塔挑战（tower challenge）。
 * 按 tower_level 的 prob_up/prob_same/prob_down 概率决定升/平/降；
 * 连升奖励、降级保护、隐藏奖品按原表字段处理。
 * R16-03 修复：
 * - 最高层边界：newLevel 不得超过 maxLevel；到顶后 result='max_reached'，不发放升层奖励。
 * - 最低层边界：newLevel 不得低于 1。
 * - 顶层终止：到达最高层后再次挑战不升层、不触发隐藏/连升奖励。
 * - 复合主键 (member_id, box_id) 保留。
 * - 幂等：同 request_id 重试返回首次结果，变参拒绝。
 * 返回挑战结果与新进度。
 */
function challenge(db, memberId, boxId, options = {}) {
  const requestId = options.request_id ?? null;
  const action = 'tower_challenge';
  const { bodyHash, findExisting, saveResult, ensureTable: ensureIdemTable } = require('./idempotency');
  ensureIdemTable(db);

  // 幂等预检（事务外）
  if (requestId) {
    const existing = findExisting(db, memberId, action, requestId);
    if (existing) {
      const summary = { action, box_id: Number(boxId) };
      if (existing.body_hash !== bodyHash(action, summary)) {
        fail(409, 'request_id 已存在但请求内容不同');
      }
      return JSON.parse(existing.result_json || '{}');
    }
  }

  return db.transaction(() => {
    if (requestId) {
      const replay = findExisting(db, memberId, action, requestId);
      if (replay) {
        const summary = { action, box_id: Number(boxId) };
        if (replay.body_hash !== bodyHash(action, summary)) fail(409, 'request_id 已存在但请求内容不同');
        return JSON.parse(replay.result_json || '{}');
      }
    }

    const box = db.prepare('SELECT * FROM blind_box WHERE id=? AND status=1').get(boxId);
    if (!box) fail(404, '盲盒不存在或已下架');
    const levels = getLevels(db, boxId);
    if (!levels.length) fail(400, '该盲盒未配置爬塔层级');

    const maxLevel = getMaxLevel(db, boxId);

    let progress = getProgress(db, memberId, boxId);
    if (!progress) {
      db.prepare('INSERT OR IGNORE INTO tower_member_progress(member_id,box_id,current_level,best_level) VALUES(?,?,1,1)').run(memberId, boxId);
      progress = getProgress(db, memberId, boxId);
    }

    const currentLevel = progress.current_level;
    // R16-03: 如果当前层不在配置中，拒绝而不是静默回退到最后一层。
    const levelConfig = levels.find(l => l.level_no === currentLevel);
    if (!levelConfig) fail(400, `当前层 ${currentLevel} 不在配置层级中`);
    const probUp = Number(levelConfig.prob_up ?? 0);
    const probSame = Number(levelConfig.prob_same ?? 0);
    const probDown = Number(levelConfig.prob_down ?? 0);
    const totalProb = probUp + probSame + probDown;
    if (totalProb <= 0) fail(400, '该层概率未配置');

    // 概率判定
    const roll = random.randomFloat() * totalProb;
    let result;
    if (roll < probUp) result = 'up';
    else if (roll < probUp + probSame) result = 'same';
    else result = 'down';

    let newLevel = currentLevel;
    let consecutiveUp = progress.consecutive_up;
    let consecutiveDown = progress.consecutive_down;
    let dropSafetyTriggered = 0;
    let hiddenPrizeTriggered = 0;

    // R16-03: 最高层边界。已在最高层时，升层请求被边界拦截，不升层、不触发升层奖励。
    const atMaxLevel = currentLevel >= maxLevel;
    if (atMaxLevel && result === 'up') {
      result = 'max_reached';
    }

    if (result === 'up') {
      newLevel = currentLevel + 1;
      // 双重保险：不得超过配置最高层
      if (newLevel > maxLevel) {
        newLevel = maxLevel;
        result = 'max_reached';
      }
      consecutiveUp = consecutiveUp + 1;
      consecutiveDown = 0;
    } else if (result === 'down') {
      // 降级保护
      const safetyEnabled = Number(levelConfig.drop_safety_enabled ?? 0) === 1;
      const safetyCount = Number(levelConfig.drop_safety_count ?? DEFAULT_DROP_SAFETY_COUNT);
      if (safetyEnabled && consecutiveDown + 1 >= safetyCount) {
        // 触发保护，不降级
        dropSafetyTriggered = 1;
        consecutiveDown = 0;
        result = 'same';
      } else {
        newLevel = Math.max(1, currentLevel - 1);
        consecutiveDown = consecutiveDown + 1;
        consecutiveUp = 0;
      }
    } else if (result === 'max_reached') {
      // 顶层终止：不升层，连升/连降清零，不触发升层奖励。
      newLevel = currentLevel;
      consecutiveUp = 0;
      consecutiveDown = 0;
    } else {
      // same: 连升/连降清零
      consecutiveUp = 0;
      consecutiveDown = 0;
    }

    // R16-03: 隐藏奖品仅在真正升层（result==='up'）且未达最高层时触发。
    if (levelConfig.hidden_prize_goods_id && result === 'up') {
      hiddenPrizeTriggered = 1;
    }

    // 连升奖励
    const upThreshold = Number(levelConfig.consecutive_up_threshold ?? DEFAULT_CONSECUTIVE_UP_THRESHOLD);
    let rewardType = levelConfig.reward_type ?? null;
    let rewardId = levelConfig.reward_id ?? null;
    let rewardQty = levelConfig.reward_qty ?? null;
    const consecutiveBonusTriggered = consecutiveUp > 0 && consecutiveUp % upThreshold === 0;
    if (consecutiveBonusTriggered) {
      rewardType = rewardType || 'consecutive_up_bonus';
    }

    // R15-P0-02: 实际发放奖励（入账/扣库存），不只是记录 metadata
    const rewardRecords = [];
    
    // 1. 隐藏奖品发放
    if (hiddenPrizeTriggered && levelConfig.hidden_prize_goods_id) {
      const goodsId = Number(levelConfig.hidden_prize_goods_id);
      const goods = db.prepare('SELECT * FROM blind_box_goods WHERE id=? AND box_id=?').get(goodsId, boxId);
      if (goods && (goods.stock === -1 || goods.stock > 0)) {
        // 扣减库存
        if (goods.stock !== -1) {
          const stockUpdate = db.prepare('UPDATE blind_box_goods SET stock=stock-1 WHERE id=? AND stock>0').run(goodsId);
          if (stockUpdate.changes === 0) throw new Error('HIDDEN_PRIZE_STOCK_EMPTY');
        }
        // 发放奖品到 prize_record
        const prizeInfo = db.prepare(`
          INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image,
            goods_level, prize_value, status, version_id, odds_id, odds_group_id,
            snapshot_hash, rate_at_draw, redraw_count)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, NULL, NULL, 0)
        `).run(
          `TOWER${Date.now()}`, memberId, boxId, goodsId, goods.goods_name,
          goods.goods_image || goods.image, goods.goods_level, goods.prize_value
        );
        rewardRecords.push({
          type: 'hidden_prize',
          goods_id: goodsId,
          goods_name: goods.goods_name,
          prize_record_id: prizeInfo.lastInsertRowid,
        });
        db.prepare(`
          INSERT INTO tower_reward_record(member_id, box_id, level_no, reward_type, reward_id, reward_qty, goods_id, goods_name, status)
          VALUES(?,?,?,?,?,?,?,?,0)
        `).run(memberId, boxId, currentLevel, 'hidden_prize', goodsId, 1, goodsId, goods.goods_name);
      }
    }
    
    // 2. 连升奖励发放。配置数量必须等于真实发放数量，不足库存时整笔事务回滚。
    if (consecutiveBonusTriggered && rewardType) {
      const qty = Number(rewardQty);
      if (!Number.isInteger(qty) || qty < 1) throw new Error('CONSECUTIVE_BONUS_QUANTITY_INVALID');
      if (rewardId) {
        if (rewardType === 'goods') {
          const goodsId = Number(rewardId);
          const goods = db.prepare('SELECT * FROM blind_box_goods WHERE id=? AND box_id=?').get(goodsId, boxId);
          if (!goods) throw new Error('CONSECUTIVE_BONUS_GOODS_MISSING');
          if (goods.stock !== -1 && goods.stock < qty) throw new Error('CONSECUTIVE_BONUS_STOCK_EMPTY');
          if (goods.stock !== -1) {
            const stockUpdate = db.prepare('UPDATE blind_box_goods SET stock=stock-? WHERE id=? AND stock>=?').run(qty, goodsId, qty);
            if (stockUpdate.changes === 0) throw new Error('CONSECUTIVE_BONUS_STOCK_EMPTY');
          }
          for (let i = 0; i < qty; i++) {
            const prizeInfo = db.prepare(`
              INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image,
                goods_level, prize_value, status, version_id, odds_id, odds_group_id,
                snapshot_hash, rate_at_draw, redraw_count)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, NULL, NULL, 0)
            `).run(
              `TOWER${Date.now()}_BONUS_${i + 1}`, memberId, boxId, goodsId, goods.goods_name,
              goods.goods_image || goods.image, goods.goods_level, goods.prize_value
            );
            rewardRecords.push({
              type: 'consecutive_up_bonus',
              goods_id: goodsId,
              goods_name: goods.goods_name,
              prize_record_id: prizeInfo.lastInsertRowid,
            });
          }
          db.prepare(`
            INSERT INTO tower_reward_record(member_id, box_id, level_no, reward_type, reward_id, reward_qty, goods_id, goods_name, status)
            VALUES(?,?,?,?,?,?,?,?,0)
          `).run(memberId, boxId, currentLevel, 'consecutive_up_bonus', goodsId, qty, goodsId, goods.goods_name);
        } else if (rewardType === 'integral') {
          const amount = Number(rewardId) * qty;
          db.prepare('UPDATE member SET integral=integral+? WHERE id=?').run(amount, memberId);
          db.prepare(`
            INSERT INTO tower_reward_record(member_id, box_id, level_no, reward_type, reward_id, reward_qty, goods_id, goods_name, status)
            VALUES(?,?,?,?,?,?,?,?,0)
          `).run(memberId, boxId, currentLevel, 'consecutive_up_bonus', rewardId, qty, null, `integral:${amount}`);
          rewardRecords.push({ type: 'consecutive_up_bonus', reward_type: 'integral', amount });
        } else if (rewardType === 'coupon') {
          const template = db.prepare('SELECT * FROM coupon_template WHERE id=?').get(rewardId);
          if (!template) throw new Error('CONSECUTIVE_BONUS_COUPON_MISSING');
          for (let i = 0; i < qty; i++) {
            const coupon = db.prepare('INSERT INTO member_coupon(member_id,template_id,status,expired_at) VALUES(?,?,0,datetime("now", ?))').run(memberId, rewardId, `+${template.valid_days || 30} days`);
            rewardRecords.push({ type: 'consecutive_up_bonus', reward_type: 'coupon', coupon_id: coupon.lastInsertRowid });
          }
          db.prepare(`
            INSERT INTO tower_reward_record(member_id, box_id, level_no, reward_type, reward_id, reward_qty, goods_id, goods_name, status)
            VALUES(?,?,?,?,?,?,?,?,0)
          `).run(memberId, boxId, currentLevel, 'consecutive_up_bonus', rewardId, qty, null, template.name);
        } else {
          // R19-02: 未识别的 reward_type 必须拒绝，不能静默成功发 0 件
          throw new Error(`CONSECUTIVE_BONUS_REWARD_TYPE_UNSUPPORTED: ${rewardType}`);
        }
      } else {
        // R19-02: rewardId 缺失时拒绝
        throw new Error('CONSECUTIVE_BONUS_REWARD_ID_MISSING');
      }
    }

    const bestLevel = Math.max(progress.best_level, newLevel);
    db.prepare(`
      UPDATE tower_member_progress SET
        current_level=?, best_level=?, challenge_count=challenge_count+1,
        consecutive_up=?, consecutive_down=?, total_wins=total_wins+?,
        total_losses=total_losses+?, last_result=?, updated_at=datetime('now')
      WHERE member_id=? AND box_id=?
    `).run(
      newLevel, bestLevel, consecutiveUp, consecutiveDown,
      result === 'up' ? 1 : 0, result === 'down' ? 1 : 0,
      result, memberId, boxId
    );

    db.prepare(`
      INSERT INTO tower_event(member_id,box_id,from_level,to_level,result,consecutive_up,consecutive_down,drop_safety_triggered,hidden_prize_triggered,reward_type,reward_id,reward_qty)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      memberId, boxId, currentLevel, newLevel, result,
      consecutiveUp, consecutiveDown, dropSafetyTriggered, hiddenPrizeTriggered,
      rewardType, rewardId, rewardQty
    );

    const resultPayload = {
      box_id: Number(boxId),
      from_level: currentLevel,
      to_level: newLevel,
      result,
      consecutive_up: consecutiveUp,
      consecutive_down: consecutiveDown,
      drop_safety_triggered: dropSafetyTriggered,
      hidden_prize_triggered: hiddenPrizeTriggered,
      reward_type: rewardType,
      reward_id: rewardId,
      reward_qty: rewardQty,
      consecutive_bonus_triggered: consecutiveBonusTriggered,
      rewards: rewardRecords,
      best_level: bestLevel,
      challenge_count: progress.challenge_count + 1,
      max_level: maxLevel,
      at_max_level: newLevel >= maxLevel,
    };

    if (requestId) {
      saveResult(db, memberId, action, requestId, bodyHash(action, { action, box_id: Number(boxId) }), resultPayload);
    }

    return resultPayload;
  }).immediate();
}

/**
 * 爬塔排行（towerRank 端点）。
 * 按 best_level 降序、challenge_count 降序排名。
 */
function getRank(db) {
  const rows = db.prepare(`
    SELECT p.member_id, m.nickname, m.avatar,
           p.box_id, p.current_level, p.best_level, p.challenge_count,
           p.total_wins, p.total_losses,
           RANK() OVER (ORDER BY p.best_level DESC, p.challenge_count DESC, p.member_id ASC) as rank
    FROM tower_member_progress p
    LEFT JOIN member m ON m.id = p.member_id
    ORDER BY p.best_level DESC, p.challenge_count DESC, p.member_id ASC
    LIMIT 50
  `).all();
  return rows;
}

module.exports = {
  ensureSchema,
  getConfigDetail,
  getLevelDetail,
  challenge,
  getRank,
  getProgress,
  getLevels,
};
