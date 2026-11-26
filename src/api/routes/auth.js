const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDB } = require('../lib/db');
const { createLoginRateLimiter } = require('../lib/security');
const {fingerprint}=require('../lib/session-state');

const router = express.Router();
const JWT_SECRET = require('../lib/secret').resolveJwtSecret();

// 登录速率限制：15分钟内最多5次尝试
const loginLimiter = createLoginRateLimiter(900000, 5);

// 注册
router.post('/register', async (req, res) => {
  const { mobile, password, invite_code, adult_confirmed } = req.body;
  
  if (!mobile || !password) {
    return res.json({ code: 400, msg: '手机号和密码不能为空' });
  }
  // 约束 B8：18+ 门——注册必须显式声明已满 18 岁
  // H05：mobile+code 注册（验证码注册路径——账密注册并存；有 code 时强校验）
  const { sms_code } = req.body || {};
  if (sms_code) {
    const row = db.prepare("SELECT * FROM sms_code_log WHERE mobile = ? AND purpose = 'login' ORDER BY id DESC LIMIT 1").get(String(mobile || '').trim());
    const hash = sms_code && require('crypto').createHash('sha256').update(String(sms_code) + '|' + String(mobile || '').trim()).digest('hex');
    if (!row || row.used || row.code_hash !== hash) return res.json({ code: 422, msg: 'ERR_CODE_WRONG', data: null });
    db.prepare('UPDATE sms_code_log SET used = 1 WHERE id = ?').run(row.id);
  }
  if (adult_confirmed !== true) {
    return res.json({ code: 422, msg: 'Debes confirmar que tienes 18+ años', data: null });
  }
  
  const db = getDB();
  
  // 检查手机号是否已注册
  const existing = db.prepare('SELECT id FROM member WHERE mobile = ?').get(mobile);
  if (existing) {
    return res.json({ code: 400, msg: '手机号已注册' });
  }
  
  // 查找邀请人
  let inviter_id = null;
  if (invite_code) {
    const inviter = db.prepare('SELECT id FROM member WHERE invite_code = ?').get(invite_code);
    if (inviter) inviter_id = inviter.id;
  }
  
  // 加密密码
  const hashedPassword = bcrypt.hashSync(password, 10);
  
  // 生成邀请码
  const newInviteCode = 'INV' + Date.now().toString(36).toUpperCase();
  
  // 插入用户（E08/E11：country_code+currency_code 注册锁定，country 由 ctry/geo 头/geoip 解析）
  const regCountry = require('../lib/currency').countryFromReq(req);
  const info = db.prepare(`
    INSERT INTO member (mobile, password, invite_code, inviter_id, register_ip, country_code)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(mobile, hashedPassword, newInviteCode, inviter_id, req.ip, regCountry);
  try { require('../lib/currency').applyMemberCurrency(db, info.lastInsertRowid, regCountry); } catch (e) { console.error('[register-currency]', e.message); }

  const token = jwt.sign({ id: info.lastInsertRowid, mobile, auth_state:fingerprint('member',{id:info.lastInsertRowid,password:hashedPassword},JWT_SECRET) }, JWT_SECRET, { expiresIn: '7d' });
  // 注册钩子（J10 裂变绑定 + J26 welcome 奖；try/catch 不阻塞注册）
  try {
    const agency = require('../lib/agency');
    let refForAgency = invite_code;
    // 归因兜底：click_id → attribution.ref_code（投放链接 ref_code 与表单填写不一致时以归因为准）
    const attribution = require('../lib/attribution');
    if ((req.body || {}).click_id) {
      const ar = attribution.bindMember(db, req.body.click_id, info.lastInsertRowid);
      void ar;
      if (!refForAgency) {
        const row = attribution.getAttribution(db, req.body.click_id);
        if (row && row.ref_code) refForAgency = row.ref_code;
      }
    }
    agency.bindRelation(db, info.lastInsertRowid, refForAgency);
    const { grantWelcome } = require('../lib/onboarding-sequence');
    grantWelcome(db, info.lastInsertRowid);
    const capi = require('../services/capi');
    await capi.emit(db, 'Register', { member_id: info.lastInsertRowid, ip: req.ip, ua: req.headers['user-agent'] });
  } catch (e) { console.error('[register hooks]', e.message); }
  
  res.json({
    code: 200,
    msg: '注册成功',
    data: {
      token,
      user: {
        id: info.lastInsertRowid,
        mobile,
        invite_code: newInviteCode
      }
    }
  });
});

// 登录
router.post('/login', loginLimiter, (req, res) => {
  const { mobile, password } = req.body;
  
  if (!mobile || !password) {
    return res.json({ code: 400, msg: '手机号和密码不能为空' });
  }
  
  const db = getDB();
  const user = db.prepare(`
    SELECT id, mobile, password, nickname, avatar, balance, integral, status
    FROM member WHERE mobile = ?
  `).get(mobile);
  
  if (!user) {
    return res.json({ code: 400, msg: '用户不存在' });
  }
  
  if (user.status === 0) {
    return res.json({ code: 403, msg: '账号已被禁用' });
  }
  
  if (!bcrypt.compareSync(password, user.password)) {
    return res.json({ code: 400, msg: '密码错误' });
  }
  
  // 更新登录信息
  db.prepare(`
    UPDATE member SET last_login_ip = ?, last_login_at = datetime('now')
    WHERE id = ?
  `).run(req.ip, user.id);
  
  const token = jwt.sign({ id: user.id, mobile: user.mobile, auth_state:fingerprint('member',user,JWT_SECRET) }, JWT_SECRET, { expiresIn: '7d' });
  
  delete user.password;
  // LOOP-K N02（G-01）：冻结字段恒返回 0，字段名保留
  user.balance = 0; user.integral = 0;
  
  res.json({
    code: 200,
    msg: '登录成功',
    data: {
      token,
      user
    }
  });
});

// 获取当前用户信息
router.get('/profile', require('../middleware/auth'), (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.json({ code: 401, msg: '未登录' });
  }
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const db = getDB();
    const user = db.prepare(`
      SELECT id, mobile, nickname, avatar, balance, integral, commission_income,
             level_id, invite_code, created_at
      FROM member WHERE id = ?
    `).get(decoded.id);
    // LOOP-K N02（G-01）：冻结字段恒返回 0，字段名保留
    user.balance = 0; user.integral = 0; user.commission_income = 0;
    
    if (!user) {
      return res.json({ code: 404, msg: '用户不存在' });
    }
    
    res.json({ code: 200, data: user });
  } catch (err) {
    res.json({ code: 401, msg: 'Token无效' });
  }
});

module.exports = router;
