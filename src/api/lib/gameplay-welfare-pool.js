/**
 * 福利池（welfare_pool）专用玩法本地实现。
 *
 * 原依据：welfare_pool 表 (id, name, threshold, current_val, status, box_id,
 * daily_consumption, cover, image)；H5 pages-home-welfarePool-index /
 * welfarePoolDetail 的调用契约（GET /api/welfare_pool/list / detail / join
 * {pool_id, num}）。
 *
 * 服务端规则：会员当日消费达 threshold 后获得资格；福利池有 max_count 名额
 * 限制（由 box_id 关联的盲盒 total_box_count 或固定配置）；参与消耗 num 个
 * 名额；奖池按 box_id 关联的 blind_box_goods 分配。所有状态变更在 IMMEDIATE
 * 事务内完成并写审计。
 */
function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }
const random = require('./random');

const DEFAULT_MAX_COUNT = 100;

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS welfare_pool_participant (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pool_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      num INTEGER NOT NULL DEFAULT 1,
      status INTEGER NOT NULL DEFAULT 0,
      prize_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(pool_id, member_id)
    );
    CREATE TABLE IF NOT EXISTS welfare_pool_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pool_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      num INTEGER,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_wp_participant_pool ON welfare_pool_participant(pool_id);
    CREATE INDEX IF NOT EXISTS idx_wp_participant_member ON welfare_pool_participant(member_id);
    CREATE INDEX IF NOT EXISTS idx_wp_event_pool ON welfare_pool_event(pool_id);
  `);
}

function getPool(db, poolId) {
  return db.prepare('SELECT * FROM welfare_pool WHERE id=?').get(poolId);
}

function getTodayConsumption(db, memberId) {
  // R15-P0-03: 真实消费账本 = money_log 的 draw/goods 支出（负数金额取绝对值）
  // 站点日切：按本地日期（SQLite date('now') 为 UTC，这里使用本地日期）
  const row = db.prepare(`
    SELECT COALESCE(SUM(ABS(amount)), 0) as total
    FROM money_log
    WHERE member_id=? AND type IN ('draw','goods') AND amount < 0
      AND date(created_at, 'localtime') = date('now', 'localtime')
  `).get(memberId);
  return Number(row?.total ?? 0);
}

function getJoinedCount(db, poolId) {
  const row = db.prepare('SELECT COALESCE(SUM(num), 0) as total FROM welfare_pool_participant WHERE pool_id=?').get(poolId);
  return Number(row?.total ?? 0);
}

function getMaxCount(db, poolId) {
  const pool = getPool(db, poolId);
  if (!pool) return DEFAULT_MAX_COUNT;
  // 优先使用关联盲盒的 total_box_count，否则用固定配置
  if (pool.box_id) {
    const box = db.prepare('SELECT total_box_count FROM blind_box WHERE id=?').get(pool.box_id);
    if (box && Number(box.total_box_count) > 0) return Number(box.total_box_count);
  }
  return DEFAULT_MAX_COUNT;
}

/**
 * 福利池列表（含参与进度）。
 */
function getList(db, page = 1, limit = 200) {
  const offset = (Math.max(1, Number(page)) - 1) * Math.min(200, Math.max(1, Number(limit)));
  const rows = db.prepare('SELECT * FROM welfare_pool WHERE status=1 ORDER BY id DESC LIMIT ? OFFSET ?').all(Math.min(200, Math.max(1, Number(limit))), offset);
  return rows.map(p => {
    const joined = getJoinedCount(db, p.id);
    const max = getMaxCount(db, p.id);
    return {
      ...p,
      joined_count: joined,
      max_count: max,
      remain_quota: Math.max(0, max - joined),
      condition: p.threshold > 0 ? `Consumo diario alcanza ${p.threshold}` : null,
    };
  });
}

/**
 * 福利池详情（含参与资格）。
 */
function getDetail(db, poolId, memberId = null) {
  const pool = getPool(db, poolId);
  if (!pool) fail(404, 'La poza de beneficios no existe.');
  const joined = getJoinedCount(db, poolId);
  const max = getMaxCount(db, poolId);
  const goods = pool.box_id
    ? db.prepare('SELECT id, goods_name, goods_image, goods_level, rate, stock FROM blind_box_goods WHERE box_id=? AND status=1').all(pool.box_id)
    : [];
  const myRecords = memberId
    ? db.prepare('SELECT * FROM welfare_pool_participant WHERE pool_id=? AND member_id=? ORDER BY id DESC').all(poolId, memberId)
    : [];
  let participationAvailable = false;
  if (memberId) {
    const consumption = getTodayConsumption(db, memberId);
    participationAvailable = consumption >= Number(pool.threshold);
  }
  return {
    ...pool,
    joined_count: joined,
    max_count: max,
    remain_quota: Math.max(0, max - joined),
    condition: pool.threshold > 0 ? `Consumo diario alcanza ${pool.threshold}` : null,
    participation_available: participationAvailable,
    today_consumption: memberId ? getTodayConsumption(db, memberId) : 0,
    goods,
    my_records: myRecords,
  };
}

/**
 * 参与福利池。
 * 资格：当日消费 >= threshold；名额：剩余 > 0；次数：每会员每池 1 次。
 * R15-P0-03: 严格拒绝负/零/小数/字符串/超额 num，不 Math.max 纠正。
 * R15-P0-03: 完整流程：参与→候选→奖励→库存/流水/结果/退出。
 * IMMEDIATE 事务：UNIQUE(pool_id,member_id) 防重复参与。
 */
function join(db, memberId, poolId, num = 1) {
  return db.transaction(() => {
    const pool = getPool(db, poolId);
    if (!pool) fail(404, 'La poza de beneficios no existe.');
    if (Number(pool.status) !== 1) fail(400, 'La poza de beneficios no está abierta.');

    // R15-P0-03: 严格 num 校验——拒绝负/零/小数/字符串/超额
    const rawNum = num;
    if (rawNum === undefined || rawNum === null || rawNum === '') fail(400, 'La cantidad es obligatoria.');
    if (typeof rawNum === 'string' && !/^\d+$/.test(rawNum.trim())) fail(400, 'La cantidad debe ser un entero positivo.');
    const parsed = Number(rawNum);
    if (!Number.isSafeInteger(parsed) || parsed < 1) fail(400, 'La cantidad debe ser un entero positivo.');
    const count = parsed;
    // 单会员单池最多 1 次（每会员每池 1 次）
    const existingCheck = db.prepare('SELECT * FROM welfare_pool_participant WHERE pool_id=? AND member_id=?').get(poolId, memberId);
    if (existingCheck) fail(409, 'Ya participaste en esta poza de beneficios.');
    // 单笔上限：不超过剩余名额
    const joinedNow = getJoinedCount(db, poolId);
    const maxNow = getMaxCount(db, poolId);
    if (count > maxNow - joinedNow) fail(400, `Cupos insuficientes (restan ${maxNow - joinedNow})`);
    if (count > 100) fail(400, 'La cantidad por participación no puede superar 100.');

    // 资格检查：真实消费账本
    const consumption = getTodayConsumption(db, memberId);
    if (consumption < Number(pool.threshold)) {
      fail(403, `Consumo diario por debajo del umbral (se requiere ${pool.threshold}, actual ${consumption})`);
    }

    // 名额检查
    const joined = getJoinedCount(db, poolId);
    const max = getMaxCount(db, poolId);
    if (joined + count > max) fail(400, `Cupos insuficientes (restan ${max - joined})`);

    // R16-04: 先检查候选与库存。无可用候选时原子拒绝，不创建参与记录、不占名额、不改 current_val。
    // 候选 = box_id 关联的 status=1 且 (stock=-1 或 stock>0) 的 goods。
    let candidateGoods = [];
    if (pool.box_id) {
      candidateGoods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id=? AND status=1 AND (stock=-1 OR stock>0)').all(pool.box_id);
    }
    if (!candidateGoods.length) {
      fail(400, 'La poza de beneficios no tiene premios; participación rechazada.');
    }
    // 有限库存候选总数必须 >= count，否则原子拒绝。
    const finiteStockTotal = candidateGoods.reduce((s, g) => s + (g.stock === -1 ? Infinity : Number(g.stock)), 0);
    if (finiteStockTotal !== Infinity && finiteStockTotal < count) {
      fail(400, `Inventario insuficiente en la poza (candidatos ${finiteStockTotal}, requeridos ${count})`);
    }

    // 创建参与记录
    const id = Number(db.prepare('INSERT INTO welfare_pool_participant(pool_id,member_id,num,status) VALUES(?,?,?,0)').run(poolId, memberId, count).lastInsertRowid);

    // 奖池累计
    const poolValue = Number(pool.current_val) + count * Number(pool.daily_consumption);
    db.prepare("UPDATE welfare_pool SET current_val=? WHERE id=?").run(poolValue, poolId);

    // R15-P0-03: 完整奖励发放——候选→奖励→库存/流水/结果/退出
    const rewards = [];
    // 按 rate 加权随机选择（候选）；每次选择后重新读取库存，避免同一候选被超额选中。
    const totalRate = candidateGoods.reduce((s, g) => s + Number(g.rate || 0), 0);
    for (let i = 0; i < count; i += 1) {
      // 重新读取当前可用候选（库存可能已被前一次选择消耗）
      const available = db.prepare('SELECT * FROM blind_box_goods WHERE box_id=? AND status=1 AND (stock=-1 OR stock>0)').all(pool.box_id);
      if (!available.length) throw new Error('WELFARE_PRIZE_STOCK_EMPTY');
      const availableRate = available.reduce((s, g) => s + Number(g.rate || 0), 0);
      let selected = null;
      if (availableRate > 0) {
        let roll = random.randomFloat() * availableRate;
        for (const g of available) {
          roll -= Number(g.rate || 0);
          if (roll <= 0) { selected = g; break; }
        }
      }
      if (!selected) selected = available[random.randomBelow(available.length)];
      // 扣减库存
      if (selected.stock !== -1) {
        const stockUpdate = db.prepare('UPDATE blind_box_goods SET stock=stock-1 WHERE id=? AND stock>0').run(selected.id);
        if (stockUpdate.changes === 0) throw new Error('WELFARE_PRIZE_STOCK_EMPTY');
      }
      // 发放奖品到 prize_record
      const prizeInfo = db.prepare(`
        INSERT INTO prize_record (order_no, member_id, box_id, goods_id, goods_name, goods_image,
          goods_level, prize_value, status, version_id, odds_id, odds_group_id,
          snapshot_hash, rate_at_draw, redraw_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, NULL, NULL, 0)
      `).run(
        `WELFARE${Date.now()}_${i}`, memberId, pool.box_id, selected.id, selected.goods_name,
        selected.goods_image || selected.image, selected.goods_level, selected.prize_value
      );
      rewards.push({
        goods_id: selected.id,
        goods_name: selected.goods_name,
        prize_record_id: prizeInfo.lastInsertRowid,
      });
    }

    // 更新参与记录状态为已完成（1=已中奖/已发放）
    if (rewards.length) {
      db.prepare('UPDATE welfare_pool_participant SET status=1, prize_id=? WHERE id=?').run(rewards[0].prize_record_id, id);
    }

    db.prepare('INSERT INTO welfare_pool_event(pool_id,member_id,event_type,num,detail) VALUES(?,?,?,?,?)')
      .run(poolId, memberId, 'join', count, JSON.stringify({ consumption, threshold: pool.threshold, pool_value: poolValue, rewards }));

    return {
      pool_id: Number(poolId),
      participant_id: id,
      num: count,
      status: rewards.length ? 1 : 0,
      rewards,
      joined_count: joined + count,
      max_count: max,
      remain_quota: Math.max(0, max - joined - count),
    };
  }).immediate();
}

module.exports = {
  ensureSchema,
  getList,
  getDetail,
  join,
  getJoinedCount,
  getMaxCount,
};
