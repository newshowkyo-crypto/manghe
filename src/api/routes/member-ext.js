/**
 * 原版 H5 Member 扩展 API 路由
 * 覆盖 member 组全部 14 个端点
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { getDB } = require('../lib/db');
const { toCents, fromCents } = require('../lib/money');
const { bodyHash, ensureTable: ensureIdemTable, findExisting: findIdem, saveResult: saveIdem } = require('../lib/idempotency');
const { requestId: validateRequestId } = require('../lib/validate');
const operations = require('../lib/operations');

const router = express.Router();

ensureIdemTable(getDB());
operations.ensureSchema(getDB());
const operationsHandler = operations.handler(getDB);

function normalizeMemberCurrency(db, memberId) {
  const row = db.prepare('SELECT currency_code FROM member WHERE id = ?').get(memberId);
  const code = typeof row?.currency_code === 'string' ? row.currency_code.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : 'CNY';
}

// ==================== 地址管理 ====================
router.get('/address/list', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const addresses = db.prepare('SELECT * FROM member_address WHERE member_id = ? ORDER BY is_default DESC, id DESC').all(memberId);
  res.json({ code: 200, msg: 'success', data: addresses });
});

router.get('/address/detail/:id', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const address = db.prepare('SELECT * FROM member_address WHERE id = ? AND member_id = ?').get(req.params.id, memberId);
  if (!address) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  res.json({ code: 200, msg: 'success', data: address });
});

router.post('/address/create', (req, res) => {
  const memberId = req.user.id;
  const { name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(memberId, name, phone, province, city, district, detail, is_default || 0);
  
  res.json({ code: 200, msg: '创建成功', data: { id: result.lastInsertRowid } });
});

router.put('/address/update/:id', (req, res) => {
  const memberId = req.user.id;
  const { name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    UPDATE member_address SET consignee = ?, mobile = ?, province = ?, city = ?, district = ?, detail = ?, is_default = ?
    WHERE id = ? AND member_id = ?
  `).run(name, phone, province, city, district, detail, is_default || 0, req.params.id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '更新成功', data: null });
});

router.delete('/address/delete/:id', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  
  const result = db.prepare('DELETE FROM member_address WHERE id = ? AND member_id = ?').run(req.params.id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '删除成功', data: null });
});

// 兼容原版路径
router.get('/my_address', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const addresses = db.prepare('SELECT * FROM member_address WHERE member_id = ? ORDER BY is_default DESC, id DESC').all(memberId);
  res.json({ code: 200, msg: 'success', data: addresses });
});

router.post('/add_address', (req, res) => {
  const memberId = req.user.id;
  const { name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    INSERT INTO member_address (member_id, consignee, mobile, province, city, district, detail, is_default)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(memberId, name, phone, province, city, district, detail, is_default || 0);
  
  res.json({ code: 200, msg: '创建成功', data: { id: result.lastInsertRowid } });
});

router.post('/edit_address', (req, res) => {
  const memberId = req.user.id;
  const { id, name, phone, province, city, district, detail, is_default } = req.body;
  const db = getDB();
  
  if (!name || !phone || !detail) {
    return res.json({ code: 400, msg: '收货人、手机号、详细地址不能为空', data: null });
  }
  
  const result = db.prepare(`
    UPDATE member_address SET consignee = ?, mobile = ?, province = ?, city = ?, district = ?, detail = ?, is_default = ?
    WHERE id = ? AND member_id = ?
  `).run(name, phone, province, city, district, detail, is_default || 0, id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '更新成功', data: null });
});

router.post('/delete_address', (req, res) => {
  const memberId = req.user.id;
  const { id } = req.body;
  const db = getDB();
  
  const result = db.prepare('DELETE FROM member_address WHERE id = ? AND member_id = ?').run(id, memberId);
  
  if (result.changes === 0) {
    return res.json({ code: 404, msg: '地址不存在', data: null });
  }
  
  res.json({ code: 200, msg: '删除成功', data: null });
});

// ==================== 账号安全 ====================
router.get('/security', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const member = db.prepare('SELECT id, mobile, email, username, nickname, avatar, gender FROM member WHERE id = ?').get(memberId);
  if (!member) {
    return res.json({ code: 404, msg: '用户不存在', data: null });
  }
  res.json({ code: 200, msg: 'success', data: member });
});

router.post('/change_password', (req, res) => {
  const memberId = req.user.id;
  const { old_password, new_password } = req.body;
  const db = getDB();
  
  if (!old_password || !new_password) {
    return res.json({ code: 400, msg: '原密码和新密码不能为空', data: null });
  }
  if (new_password.length < 6) {
    return res.json({ code: 400, msg: '新密码长度不能少于6位', data: null });
  }
  
  const member = db.prepare('SELECT password FROM member WHERE id = ?').get(memberId);
  if (!member || !bcrypt.compareSync(old_password, member.password)) {
    return res.json({ code: 400, msg: '原密码错误', data: null });
  }
  
  const hashedPassword = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE member SET password = ? WHERE id = ?').run(hashedPassword, memberId);
  res.json({ code: 200, msg: '修改成功', data: null });
});

// ==================== 实名认证 ====================
// 注意：member 表无 real_name/id_card/is_real_name 字段，此功能需扩展表结构
// 当前返回未认证状态，不执行不存在的字段操作
router.get('/auth_status', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const member = db.prepare('SELECT id FROM member WHERE id = ?').get(memberId);
  if (!member) {
    return res.json({ code: 404, msg: '用户不存在', data: null });
  }
  res.json({ code: 200, msg: 'success', data: {
    is_real_name: 0,
    real_name: null,
    id_card: null,
  }});
});

router.post('/real_name_auth', (req, res) => {
  // member 表无 real_name/id_card/is_real_name 字段，无法执行实名认证
  // 返回 501 未实现，不执行不存在的字段操作
  res.json({ code: 501, msg: '实名认证功能未实现：需要扩展 member 表结构', data: null });
});

// ==================== 余额记录 ====================
router.get('/balance_records', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 20, type } = req.query;
  const db = getDB();
  
  let records;
  if (type) {
    records = db.prepare('SELECT * FROM money_log WHERE member_id = ? AND type = ? ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(memberId, type, limit, (page - 1) * limit);
  } else {
    records = db.prepare('SELECT * FROM money_log WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(memberId, limit, (page - 1) * limit);
  }
  
  res.json({ code: 200, msg: 'success', data: records });
});

// 兼容原版路径
router.get('/money_log', (req, res) => {
  const memberId = req.user.id;
  const { type = 1, page = 1, change_type = 0 } = req.query;
  const db = getDB();
  
  let records;
  if (change_type) {
    records = db.prepare('SELECT * FROM money_log WHERE member_id = ? AND type = ? AND change_type = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, type, change_type, (page - 1) * 20);
  } else {
    records = db.prepare('SELECT * FROM money_log WHERE member_id = ? AND type = ? ORDER BY id DESC LIMIT 20 OFFSET ?')
      .all(memberId, type, (page - 1) * 20);
  }
  
  res.json({ code: 200, msg: 'success', data: records });
});

router.get('/withdrawal_log', require('../lib/feature-retired').featureRetired);

// ==================== 消息中心 ====================
router.get('/message/list', (req, res) => {
  const memberId = req.user.id;
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  
  const messages = db.prepare(`
    SELECT id, 'prize' as type, goods_name as title, created_at
    FROM prize_record WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(memberId, limit, (page - 1) * limit);
  
  res.json({ code: 200, msg: 'success', data: messages });
});

router.post('/message/read', (req, res) => {
  const { id } = req.body;
  res.json({ code: 200, msg: 'success', data: null });
});

router.post('/message/read_all', (req, res) => {
  res.json({ code: 200, msg: 'success', data: null });
});

router.delete('/message/delete/:id', (req, res) => {
  res.json({ code: 200, msg: 'success', data: null });
});

router.post('/message/clear_all', (req, res) => {
  res.json({ code: 200, msg: 'success', data: null });
});

// ==================== 会员信息 ====================
router.get('/get_user_info', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const member = db.prepare('SELECT id, nickname, avatar, level_id, balance, integral, invite_code FROM member WHERE id = ?').get(memberId);
  res.json({ code: 200, msg: 'success', data: member });
});

router.post('/change_info', (req, res) => {
  const memberId = req.user.id;
  const { nickname, avatar, gender } = req.body;
  const db = getDB();
  
  db.prepare('UPDATE member SET nickname = ?, avatar = ?, gender = ? WHERE id = ?').run(nickname, avatar, gender, memberId);
  res.json({ code: 200, msg: '修改成功', data: null });
});

// ==================== 我的卡片 ====================
router.get('/get_my_card', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const cards = db.prepare('SELECT * FROM member_card WHERE member_id = ?').all(memberId);
  res.json({ code: 200, msg: 'success', data: cards });
});

// ==================== 我的优惠券 ====================
router.get('/get_my_coupon', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const coupons = db.prepare(`
    SELECT mc.*, ct.name, ct.value, ct.min_amount, ct.type, ct.scope, ct.valid_days
    FROM member_coupon mc 
    LEFT JOIN coupon_template ct ON mc.template_id = ct.id 
    WHERE mc.member_id = ?
  `).all(memberId);
  res.json({ code: 200, msg: 'success', data: coupons });
});

// ==================== 我的团队 ====================
router.get('/get_my_team', (req, res) => {
  const memberId = req.user.id;
  const { type = 1, page = 1 } = req.query;
  const db = getDB();
  const team = db.prepare('SELECT * FROM member WHERE inviter_id = ? ORDER BY id DESC LIMIT 20 OFFSET ?').all(memberId, (page - 1) * 20);
  res.json({ code: 200, msg: 'success', data: team });
});

// ==================== 签到 ====================
router.get('/get_qiandao_set_list', (req, res) => {
  const db = getDB();
  const settings = db.prepare('SELECT id, day, reward, updated_at FROM config_qiandao ORDER BY day').all();
  res.json({ code: 200, msg: 'success', data: settings });
});

router.post('/qiandao', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const currency = normalizeMemberCurrency(db, memberId);
  const today = new Date().toISOString().slice(0, 10);

  try {
    // BEGIN IMMEDIATE：并发请求串行化，不能依赖事务外预读。
    db.prepare('BEGIN IMMEDIATE').run();

    try {
      const existing = db.prepare('SELECT * FROM member_qiandao_log WHERE member_id = ? AND sign_date = ?').get(memberId, today);
      if (existing) {
        db.prepare('COMMIT').run();
        return res.json({ code: 400, msg: '今日已签到', data: null });
      }

      const member = db.prepare('SELECT balance FROM member WHERE id = ?').get(memberId);
      if (!member) {
        db.prepare('ROLLBACK').run();
        return res.json({ code: 404, msg: '用户不存在', data: null });
      }

      // 运营配置表是奖励唯一来源；随机值不能替代规则。
      // 已签到天数决定下一档奖励，重复签到在上方已拒绝。
      const signedDays = db.prepare(`
        SELECT COUNT(*) AS count FROM member_qiandao_log
        WHERE member_id = ? AND sign_date <= ?
      `).get(memberId, today).count;
      const rewardDay = Math.min(signedDays + 1, 7);
      const config = db.prepare('SELECT day, reward FROM config_qiandao WHERE day = ?').get(rewardDay);
      if (!config || !Number.isFinite(Number(config.reward)) || Number(config.reward) <= 0) {
        db.prepare('ROLLBACK').run();
        return res.json({ code: 500, msg: '签到奖励配置异常', data: null });
      }

      const reward = Number(config.reward);
      const rewardCents = toCents(reward, currency);
      const beforeCents = Math.round(member.balance);
      const afterCents = beforeCents + rewardCents;
      const insert = db.prepare(`
        INSERT INTO member_qiandao_log (member_id, sign_date, reward_type, reward_val, created_at)
        VALUES (?, ?, 1, ?, datetime('now'))
      `).run(memberId, today, reward);

      const balanceUpdate = db.prepare('UPDATE member SET balance = ? WHERE id = ?').run(afterCents, memberId);
      if (balanceUpdate.changes === 0) {
        throw new Error('MEMBER_UPDATE_FAILED');
      }

      db.prepare(`
        INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no)
        VALUES (?, 'qiandao', ?, ?, ?, '签到奖励', ?)
      `).run(memberId, rewardCents, beforeCents, afterCents, `QD${insert.lastInsertRowid}`);

      db.prepare('COMMIT').run();
      res.json({ code: 200, msg: '签到成功', data: {
        reward,
        reward_cents: rewardCents,
        currency,
        reward_day: rewardDay,
        balance_cents: afterCents,
      } });
    } catch (e) {
      db.prepare('ROLLBACK').run();
      throw e;
    }
  } catch (e) {
    console.error('[qiandao]', e.message);
    res.json({ code: 500, msg: '签到失败', data: null });
  }
});

// ==================== 每日金额 ====================
router.get('/get_day_money', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const today = new Date().toISOString().slice(0, 10);
  const logs = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM money_log WHERE member_id = ? AND created_at LIKE ?').get(memberId, `${today}%`);
  res.json({ code: 200, msg: 'success', data: { total: logs.total } });
});

// ==================== 小程序分享二维码 ====================
router.get('/get_wxamp_share_qrcode', (req, res) => {
  res.json({ code: 200, msg: 'success', data: { qrcode: null } });
});

// ==================== 隐私中心 ====================
router.get('/privacy_center', (req, res) => {
  res.json({ code: 200, msg: 'success', data: {
    privacy_policy: '/agreement/privacy',
    user_agreement: '/agreement/user',
  }});
});

// ==================== 绑定邀请码 ====================
router.post('/bind_invite_code', (req, res) => {
  const memberId = req.user.id;
  const { invite_code } = req.body;
  const db = getDB();
  
  const inviter = db.prepare('SELECT id FROM member WHERE invite_code = ?').get(invite_code);
  if (!inviter) {
    return res.json({ code: 404, msg: '邀请码不存在', data: null });
  }
  
  db.prepare('UPDATE member SET inviter_id = ? WHERE id = ?').run(inviter.id, memberId);
  res.json({ code: 200, msg: '绑定成功', data: null });
});

// ==================== 绑定手机 ====================
router.post('/bind_mobile', (req, res) => {
  const memberId = req.user.id;
  const { mobile, code } = req.body;
  const db = getDB();
  
  db.prepare('UPDATE member SET mobile = ? WHERE id = ?').run(mobile, memberId);
  res.json({ code: 200, msg: '绑定成功', data: null });
});

// ==================== CDK 兑换 ====================
// 使用 operations 模块：IMMEDIATE 事务、幂等、每用户限制、字符串 reward_type
router.post('/cdkey', operationsHandler.redeemCdkey);

// ==================== 账号删除 ====================
router.post('/request_account_delete', (req, res) => {
  res.json({ code: 200, msg: '申请成功', data: null });
});

router.post('/cancel_account_delete', (req, res) => {
  res.json({ code: 200, msg: '取消成功', data: null });
});

router.post('/request_data_export', (req, res) => {
  res.json({ code: 200, msg: '申请成功', data: null });
});

// ==================== 更新隐私偏好 ====================
router.post('/update_privacy_preferences', (req, res) => {
  res.json({ code: 200, msg: '更新成功', data: null });
});

// ==================== 分享 ====================
router.post('/share', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const member = db.prepare('SELECT invite_code FROM member WHERE id = ?').get(memberId);
  res.json({ code: 200, msg: 'success', data: { invite_code: member.invite_code } });
});

// ==================== 查找优惠券 ====================
router.get('/find_coupon', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const coupons = db.prepare(`
    SELECT mc.*, ct.name, ct.value, ct.min_amount, ct.type, ct.scope
    FROM member_coupon mc
    LEFT JOIN coupon_template ct ON mc.template_id = ct.id
    WHERE mc.member_id = ? AND mc.status = 1
  `).all(memberId);
  res.json({ code: 200, msg: 'success', data: coupons });
});

// ==================== 领取优惠券 ====================
router.post('/receive_coupon', (req, res) => {
  const memberId = req.user.id;
  const { coupon_id } = req.body;
  const db = getDB();
  
  if (!coupon_id) {
    return res.json({ code: 400, msg: '优惠券ID不能为空', data: null });
  }
  
  const tx = db.transaction(() => {
    const coupon = db.prepare('SELECT * FROM coupon_template WHERE id = ? AND status = 1').get(coupon_id);
    if (!coupon) {
      throw new Error('COUPON_NOT_FOUND');
    }
    
    // 检查有效期
    const now = Date.now();
    if (coupon.start_at && coupon.start_at > now) {
      throw new Error('COUPON_NOT_STARTED');
    }
    if (coupon.end_at && coupon.end_at < now) {
      throw new Error('COUPON_EXPIRED');
    }
    
    // 检查领取限制
    if (coupon.per_limit > 0) {
      const count = db.prepare('SELECT COUNT(*) c FROM member_coupon WHERE member_id = ? AND template_id = ?').get(memberId, coupon_id).c;
      if (count >= coupon.per_limit) {
        throw new Error('COUPON_LIMIT_REACHED');
      }
    }
    
    // 插入会员优惠券
    const result = db.prepare(`
      INSERT INTO member_coupon (member_id, template_id, status, obtained_at, expired_at) 
      VALUES (?, ?, 1, datetime(\'now\'), datetime(\'now\', '+${coupon.valid_days || 30} days'))
    `).run(memberId, coupon_id);
    
    return result.lastInsertRowid;
  });
  
  try {
    const id = tx();
    res.json({ code: 200, msg: '领取成功', data: { id } });
  } catch (e) {
    if (e.message === 'COUPON_NOT_FOUND') {
      return res.json({ code: 404, msg: '优惠券不存在', data: null });
    }
    if (e.message === 'COUPON_NOT_STARTED') {
      return res.json({ code: 400, msg: '优惠券尚未生效', data: null });
    }
    if (e.message === 'COUPON_EXPIRED') {
      return res.json({ code: 400, msg: '优惠券已过期', data: null });
    }
    if (e.message === 'COUPON_LIMIT_REACHED') {
      return res.json({ code: 400, msg: '已达领取上限', data: null });
    }
    console.error('[receive_coupon]', e.message);
    res.json({ code: 500, msg: '领取失败', data: null });
  }
});

// ==================== 获取任务信息 ====================
router.post('/get_task_info', (req, res) => {
  const db = getDB();
  const tasks = db.prepare('SELECT * FROM task WHERE status = 1').all();
  res.json({ code: 200, msg: 'success', data: tasks });
});

// ==================== 提现（LOOP-K N01：上游提现链路下线，G-20） ====================
router.post('/withdrawal', require('../lib/feature-retired').featureRetired);
router.get('/withdrawal_banks', require('../lib/feature-retired').featureRetired);

// ==================== 邀请佣金明细（LOOP-K N01 / G-23） ====================
// 只读：只列本人 commission_ledger_mx，不返回 from_member_id、手机号等被邀请人信息
router.get('/commission_log', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  let page = Number(req.query.page || 1);
  let limit = Number(req.query.limit || 20);
  if (!Number.isSafeInteger(page) || page < 1) page = 1;
  if (!Number.isSafeInteger(limit) || limit < 1) limit = 20;
  if (limit > 50) limit = 50;
  const total = db.prepare('SELECT COUNT(*) c FROM commission_ledger_mx WHERE member_id = ?').get(memberId).c;
  const list = db.prepare('SELECT id, base_amount, rate_bps, commission, currency, status, unfreeze_at, created_at FROM commission_ledger_mx WHERE member_id = ? ORDER BY id DESC LIMIT ? OFFSET ?')
    .all(memberId, limit, (page - 1) * limit);
  res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// ==================== MX 双余额 wallet（任务卡 J15 / API规格 §2）====================
// 实际挂载路径 /api/member/wallet（member-ext 挂载于 /api/member，见 index.js）；
// 数据面 = lib/wallet.js（balance_mx 分 / prize_cash 分，唯一资金入口）
router.get('/wallet', (req, res) => {
  const m = getDB().prepare('SELECT balance_mx, prize_cash, currency_code FROM member WHERE id = ?').get(req.user.id);
  if (!m) return res.json({ code: 404, msg: '会员不存在', data: null });
  const kycThreshold = Number(process.env.MX_KYC_THRESHOLD_MX) || 200000; // MXN 分（MX$2,000）
  const currency = require('../lib/currency');
  const currencyCode = m.currency_code || 'MXN';
  const def = currency.isSupported(currencyCode) ? currency.CURRENCIES[currencyCode] : currency.CURRENCIES.MXN;
  return res.json({
    code: 200, msg: 'success',
    data: {
      balance: m.balance_mx,
      balance_locked: false,
      prize_cash: m.prize_cash,
      prize_cash_withdrawable: m.prize_cash > 0,
      kyc_required_threshold_mx: kycThreshold,
      currency: currencyCode,          // E08：余额计价币种（minor unit）
      currency_symbol: def.symbol,     // 展示符号（MX$/COP$/CLP$/S/）
    },
  });
});

// ==================== 注册后诱导时序（任务卡 J26）====================
router.get('/onboarding_state', (req, res) => {
  const { state } = require('../lib/onboarding-sequence');
  return res.json({ code: 200, msg: 'success', data: state(getDB(), req.user.id) });
});


module.exports = router;
