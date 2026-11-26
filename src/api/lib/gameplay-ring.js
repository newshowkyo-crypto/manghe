/**
 * 擂台赏（ring/pk）专用玩法本地实现。
 *
 * 原依据：blind_box.pk_integer / a_type=1；
 * H5 pages-home-ring-index 的调用契约（get_pxbox_detail / get_lt_odds /
 * get_pkhouse_list）；原表 blind_box.pk_integer 为 PK 值，a_type=1 标识擂台。
 *
 * 服务端规则：擂台盲盒有 PK 值（pk_integer），会员挑战时与当前擂主 PK 值
 * 比较，高者成为新擂主；挑战失败 PK 值不变。所有状态变更在 IMMEDIATE
 * 事务内完成并写审计。
 */
function fail(code, msg) { throw Object.assign(new Error(msg), { businessCode: code }); }

function ensureSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ring_battle (
      box_id INTEGER PRIMARY KEY,
      current_lord_member_id INTEGER,
      current_lord_pk INTEGER NOT NULL DEFAULT 0,
      current_lord_nickname TEXT,
      total_challenges INTEGER NOT NULL DEFAULT 0,
      total_wins INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS ring_challenge_record (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      challenger_member_id INTEGER NOT NULL,
      challenger_pk INTEGER NOT NULL,
      lord_member_id INTEGER,
      lord_pk INTEGER,
      result TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS ring_event (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      box_id INTEGER NOT NULL,
      member_id INTEGER,
      event_type TEXT NOT NULL,
      pk_value INTEGER,
      opponent_member_id INTEGER,
      opponent_pk INTEGER,
      result TEXT,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_ring_record_box ON ring_challenge_record(box_id);
    CREATE INDEX IF NOT EXISTS idx_ring_event_box ON ring_event(box_id);
  `);
}

function getBattle(db, boxId) {
  return db.prepare('SELECT * FROM ring_battle WHERE box_id=?').get(boxId);
}

function ensureBattle(db, boxId) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  let battle = getBattle(db, boxId);
  if (!battle) {
    db.prepare('INSERT INTO ring_battle(box_id,current_lord_pk) VALUES(?,0)').run(boxId);
    battle = getBattle(db, boxId);
  }
  return { box, battle };
}

/**
 * 获取擂台详情（get_pxbox_detail 端点）。
 * 返回盲盒信息 + 当前擂主 + 对战状态。
 */
function getDetail(db, boxId, type = 0) {
  const { box, battle } = ensureBattle(db, boxId);
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id=? AND status=1').all(boxId);
  const recentChallenges = db.prepare(`
    SELECT rcr.*, m.nickname as challenger_nickname, m.avatar as challenger_avatar
    FROM ring_challenge_record rcr
    LEFT JOIN member m ON m.id = rcr.challenger_member_id
    WHERE rcr.box_id=?
    ORDER BY rcr.id DESC LIMIT 10
  `).all(boxId);
  return {
    box: {
      id: box.id,
      name: box.name,
      cover_image: box.cover_image,
      price: box.price,
      pk_integer: box.pk_integer,
      a_type: box.a_type,
      type: box.type,
    },
    battle: {
      current_lord_member_id: battle.current_lord_member_id,
      current_lord_pk: battle.current_lord_pk,
      current_lord_nickname: battle.current_lord_nickname,
      total_challenges: battle.total_challenges,
      total_wins: battle.total_wins,
      status: battle.status,
    },
    goods,
    recent_challenges: recentChallenges,
  };
}

/**
 * 获取 LT 概率（get_lt_odds 端点）。
 * 按箱号返回该箱号的概率分布。
 */
function getLtOdds(db, boxId, xiangNumber) {
  const box = db.prepare('SELECT * FROM blind_box WHERE id=?').get(boxId);
  if (!box) fail(404, 'La caja misteriosa no existe.');
  const xiang = Number(xiangNumber);
  if (!Number.isInteger(xiang) || xiang < 1) fail(400, 'Número de caja no válido.');
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id=? AND status=1 ORDER BY rate DESC').all(boxId);
  return {
    box_id: Number(boxId),
    xiang_number: xiang,
    odds: goods.map(g => ({
      goods_id: g.id,
      goods_name: g.goods_name,
      goods_level: g.goods_level,
      rate: g.rate,
      probability: g.probability,
      stock: g.stock,
    })),
  };
}

/**
 * 获取 PK 房间列表（get_pkhouse_list 端点）。
 * 返回所有擂台盲盒及其当前擂主状态。
 */
function getPkHouseList(db, status = null) {
  const boxes = db.prepare(`
    SELECT b.*, rb.current_lord_member_id, rb.current_lord_pk, rb.current_lord_nickname,
           rb.total_challenges, rb.total_wins, rb.status as battle_status
    FROM blind_box b
    LEFT JOIN ring_battle rb ON rb.box_id = b.id
    WHERE b.status=1 AND (b.a_type=1 OR b.type=3)
    ORDER BY b.sort DESC, b.id DESC
    LIMIT 50
  `).all();
  return boxes.map(b => ({
    box_id: b.id,
    name: b.name,
    cover_image: b.cover_image,
    price: b.price,
    pk_integer: b.pk_integer,
    current_lord_member_id: b.current_lord_member_id,
    current_lord_pk: b.current_lord_pk,
    current_lord_nickname: b.current_lord_nickname,
    total_challenges: b.total_challenges ?? 0,
    total_wins: b.total_wins ?? 0,
    battle_status: b.battle_status ?? 'open',
  }));
}

/**
 * 擂台挑战（ring challenge）。
 * 会员用自身 PK 值挑战当前擂主，高者胜。
 * IMMEDIATE 事务：防止并发挑战导致状态不一致。
 */
function challenge(db, memberId, boxId, challengerPk) {
  return db.transaction(() => {
    const { box, battle } = ensureBattle(db, boxId);
    const pk = Number(challengerPk);
    if (!Number.isInteger(pk) || pk < 0) fail(400, 'PK no válido.');
    if (battle.status !== 'open') fail(400, 'El torneo está cerrado.');

    const member = db.prepare('SELECT id, nickname, avatar FROM member WHERE id=?').get(memberId);
    if (!member) fail(404, 'El usuario no existe.');

    // 不能挑战自己
    if (battle.current_lord_member_id === memberId) {
      fail(400, 'No puedes retarte a ti mismo.');
    }

    let result;
    let newLordMemberId = battle.current_lord_member_id;
    let newLordPk = battle.current_lord_pk;
    let newLordNickname = battle.current_lord_nickname;

    if (pk > battle.current_lord_pk) {
      // 挑战成功，成为新擂主
      result = 'win';
      newLordMemberId = memberId;
      newLordPk = pk;
      newLordNickname = member.nickname;
    } else if (pk === battle.current_lord_pk) {
      result = 'draw';
    } else {
      result = 'lose';
    }

    db.prepare(`
      UPDATE ring_battle SET
        current_lord_member_id=?, current_lord_pk=?, current_lord_nickname=?,
        total_challenges=total_challenges+1, total_wins=total_wins+?,
        updated_at=datetime('now')
      WHERE box_id=?
    `).run(newLordMemberId, newLordPk, newLordNickname, result === 'win' ? 1 : 0, boxId);

    db.prepare(`
      INSERT INTO ring_challenge_record(box_id,challenger_member_id,challenger_pk,lord_member_id,lord_pk,result)
      VALUES(?,?,?,?,?,?)
    `).run(boxId, memberId, pk, battle.current_lord_member_id, battle.current_lord_pk, result);

    db.prepare(`
      INSERT INTO ring_event(box_id,member_id,event_type,pk_value,opponent_member_id,opponent_pk,result)
      VALUES(?,?,?,?,?,?,?)
    `).run(boxId, memberId, 'challenge', pk, battle.current_lord_member_id, battle.current_lord_pk, result);

    return {
      box_id: Number(boxId),
      challenger_member_id: memberId,
      challenger_pk: pk,
      result,
      current_lord_member_id: newLordMemberId,
      current_lord_pk: newLordPk,
      current_lord_nickname: newLordNickname,
      total_challenges: battle.total_challenges + 1,
      total_wins: battle.total_wins + (result === 'win' ? 1 : 0),
    };
  }).immediate();
}

module.exports = {
  ensureSchema,
  getDetail,
  getLtOdds,
  getPkHouseList,
  challenge,
  getBattle,
};
