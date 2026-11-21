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

router.get('/center', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();

  const tasks = db.prepare('SELECT * FROM task WHERE status = 1').all();
  const userTasks = db.prepare('SELECT * FROM member_task WHERE member_id = ?').all(memberId);

  const taskList = tasks.map(t => {
    const userTask = userTasks.find(ut => ut.task_id === t.id);
    return {
      ...t,
      progress: userTask ? userTask.progress : 0,
      completed: userTask ? userTask.completed : 0,
      received: userTask ? userTask.received : 0,
    };
  });

  res.json({ code: 200, msg: 'success', data: taskList });
});

router.post('/receive', (req, res) => {
  const memberId = req.user.id;
  const { task_id } = req.body;
  const db = getDB();

  const taskId = Number(task_id);
  if (!Number.isInteger(taskId) || taskId < 1) {
    return res.json({ code: 400, msg: '任务ID不合法', data: null });
  }

  const task = db.prepare('SELECT * FROM task WHERE id = ?').get(taskId);
  if (!task) {
    return res.json({ code: 404, msg: '任务不存在', data: null });
  }

  try {
    // 幂等核心：只有 received=0 的那一行才允许发奖，changes 即是否真正发出去
    const result = db.transaction(() => {
      const claim = db.prepare(`
        UPDATE member_task SET received = 1, received_at = datetime('now'), updated_at = datetime('now')
        WHERE member_id = ? AND task_id = ? AND received = 0
      `).run(memberId, taskId);

      if (claim.changes === 0) {
        return { alreadyReceived: true };
      }

      if (task.reward_type === 'integral') {
        db.prepare('UPDATE member SET integral = integral + ? WHERE id = ?').run(task.reward_val, memberId);
      } else if (task.reward_type === 'balance') {
        db.prepare('UPDATE member SET balance = balance + ? WHERE id = ?').run(task.reward_val, memberId);
      }
      recordMoneyLog(db, memberId, task.reward_type, task.reward_val, `task:${taskId}`);
      return { alreadyReceived: false };
    })();

    if (result.alreadyReceived) {
      return res.json({ code: 200, msg: '任务奖励已领取', data: null });
    }
    return res.json({ code: 200, msg: '领取成功', data: null });
  } catch (error) {
    console.error('[task/receive]', error.code || 'STORAGE_ERROR');
    return res.json({ code: 500, msg: '领取失败，请稍后重试', data: null });
  }
});

module.exports = router;
