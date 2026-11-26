/**
 * R6-P1-02: 排行榜路由
 * 覆盖 /api/ranking/* 和 /api/Rank/* 端点
 */
const express = require('express');
const { getDB } = require('../lib/db');

const router = express.Router();

// ==================== 爬塔排行榜 ====================
router.get('/tower', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  const { uid } = req.query;
  
  // 查询 lord_record 表获取爬塔记录
  // lord_record 表结构: id, box_id, member_id, prize_id, created_at
  // 按 member_id 聚合统计记录数作为排名依据
  const records = db.prepare(`
    SELECT m.id as member_id, m.nickname, m.avatar,
           COUNT(lr.id) as record_count,
           MAX(lr.created_at) as updated_at
    FROM member m
    LEFT JOIN lord_record lr ON m.id = lr.member_id
    GROUP BY m.id
    ORDER BY record_count DESC, m.id ASC
    LIMIT 100
  `).all();
  
  // 计算排名
  const rankedList = records.map((record, index) => ({
    ...record,
    rank: index + 1,
    score: record.record_count,
  }));
  
  // 查询当前用户排名
  let myRank = null;
  if (uid) {
    const userRecord = rankedList.find(r => r.member_id === parseInt(uid));
    if (userRecord) {
      myRank = {
        rank: userRecord.rank,
        score: userRecord.score,
        nickname: userRecord.nickname,
        avatar: userRecord.avatar,
      };
    }
  }
  
  res.json({
    code: 200,
    msg: 'success',
    data: {
      list: rankedList,
      my_rank: myRank,
    },
  });
});

// ==================== 通用排行榜 ====================
router.get('/index', require('../lib/legacy-gameplay').legacyGameplayGuard, (req, res) => {
  const db = getDB();
  const { type = 'consume', uid } = req.query;
  
  let ranks = [];
  
  if (type === 'consume') {
    // 消费排行榜
    ranks = db.prepare(`
      SELECT m.id, m.nickname, m.avatar, 
             COALESCE(SUM(ml.amount), 0) as value
      FROM member m
      LEFT JOIN money_log ml ON m.id = ml.member_id AND ml.amount > 0
      GROUP BY m.id
      ORDER BY value DESC
      LIMIT 100
    `).all();
  } else if (type === 'lucky') {
    // 幸运排行榜（抽奖次数）
    ranks = db.prepare(`
      SELECT m.id, m.nickname, m.avatar,
             COUNT(pr.id) as value
      FROM member m
      LEFT JOIN prize_record pr ON m.id = pr.member_id
      GROUP BY m.id
      ORDER BY value DESC
      LIMIT 100
    `).all();
  } else if (type === 'invite') {
    // 邀请排行榜
    ranks = db.prepare(`
      SELECT m.id, m.nickname, m.avatar,
             COUNT(m2.id) as value
      FROM member m
      LEFT JOIN member m2 ON m.id = m2.inviter_id
      GROUP BY m.id
      ORDER BY value DESC
      LIMIT 100
    `).all();
  }
  
  // 计算排名
  const rankedList = ranks.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));
  
  // 查询当前用户排名
  let myRank = null;
  if (uid) {
    const userRank = rankedList.find(r => r.id === parseInt(uid));
    if (userRank) {
      myRank = {
        rank: userRank.rank,
        value: userRank.value,
        nickname: userRank.nickname,
        avatar: userRank.avatar,
      };
    }
  }
  
  res.json({
    code: 200,
    msg: 'success',
    data: {
      list: rankedList,
      my_rank: myRank,
    },
  });
});

module.exports = router;
