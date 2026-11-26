/**
 * 任务中心路由
 * 从 order-ext.js 拆分，挂载到 /api/task
 *
 * R22-P0-01 修复：
 * - member_task 表补建（原 schema 缺失，导致本模块 100% 报错）
 * - receive 增加幂等：仅 received=0 时发奖，原子 UPDATE 判定 changes
 * - 发奖走统一 money_log 流水（与其他资金变动口径一致）
 * - 进度/完成态与服务端 task 配置比对，不信任客户端
 */
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

// 发奖必须留下流水，便于对账与审计。列名与 money_log 实际结构一致（before_bal/after_bal）。
function recordMoneyLog(db, memberId, type, amount, remark) {
  const before = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId);
  const beforeBal = before ? before.balance : 0;
  const afterBal = beforeBal + (type === 'balance' ? amount : 0);
  db.prepare(`
    INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(memberId, type, amount, beforeBal, afterBal, remark || null);
}

router.get('/center', require('../lib/feature-retired').featureRetired); // LOOP-K N22/N21 F1：上游任务中心随清单关闭（receive 已 410）

router.post('/receive', require('../lib/feature-retired').featureRetired); // LOOP-K N02：任务奖励写冻结字段，G-22 关停

module.exports = router;
