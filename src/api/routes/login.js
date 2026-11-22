/**
 * 原版 H5 login 路由（R4-P0-02 修复）
 *
 * 修复：
 * - 全部登录/注册/改密/重置复用 bcrypt + JWT
 * - 验证码绑定账户/用途/有效期/次数/单次使用
 * - 重置后按策略撤销会话
 * - 未验证任何路径不能写密码
 * - 不日志输出凭据
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { createLoginRateLimiter } = require('../lib/security');

const router = express.Router();
const JWT_SECRET = require('../lib/secret').resolveJwtSecret();

// 登录速率限制：15分钟内最多5次尝试
const loginLimiter = createLoginRateLimiter(900000, 5);

// 生成 JWT token
function generateToken(memberId, mobile) {
  const member=getDB().prepare('SELECT id,password FROM member WHERE id=?').get(memberId);
  if(!member)throw new Error('Member not found');
  return jwt.sign({ id: memberId, mobile, role: 'member',auth_state:require('../lib/session-state').fingerprint('member',member,JWT_SECRET) }, JWT_SECRET, { expiresIn: '7d' });
}

// 生成验证码（6位数字）
function generateCode() {
  return require('crypto').randomInt(100000, 1000000).toString();
}

// 存储验证码（内存，生产环境应使用 Redis）
const codeStore = new Map(); // key: `${type}:${account}`, value: { code, expires, attempts, used }

// 发送验证码（模拟）
// R22-P1-04: 原实现把验证码明文打印到日志，任何能读日志的人可据此接管任意账号。
// 现在只记录发送事实与目标账号，验证码本身不落日志。
function sendCode(account, type, code) {
  // 实际应调用短信/邮件服务
  console.log(`[${type}] 验证码已发送 -> ${account}`);
  // 开发联调如需查看验证码，请设置 DEBUG_VERIFICATION_CODE=true（生产务必关闭）
  if (process.env.DEBUG_VERIFICATION_CODE === 'true') {
    console.log(`[${type}] 验证码(调试): ${code}`);
  }
}

// 验证验证码
function verifyCode(account, type, code) {
  const key = `${type}:${account}`;
  const stored = codeStore.get(key);
  
  if (!stored) {
    return { valid: false, msg: '验证码不存在或已过期' };
  }
  
  if (stored.used) {
    return { valid: false, msg: '验证码已使用' };
  }
  
  if (Date.now() > stored.expires) {
    codeStore.delete(key);
    return { valid: false, msg: '验证码已过期' };
  }
  
  if (stored.attempts >= 5) {
    codeStore.delete(key);
    return { valid: false, msg: '验证次数过多，请重新获取' };
  }
  
  if (stored.code !== code) {
    stored.attempts++;
    return { valid: false, msg: '验证码错误' };
  }
  
  // 标记为已使用
  stored.used = true;
  return { valid: true };
}

// ==================== 账号登录 ====================
router.post('/account_login', loginLimiter, (req, res) => {
  const { account, password } = req.body;
  
  if (!account || !password) {
    return res.json({ code: 400, msg: '账号和密码不能为空', data: null });
  }
  
  const db = getDB();
  
  // 查找用户（支持手机号/邮箱/用户名）
  const member = db.prepare(`
    SELECT id, mobile, email, username, password, nickname, avatar, balance, integral, status
    FROM member 
    WHERE mobile = ? OR email = ? OR username = ?
  `).get(account, account, account);
  
  if (!member) {
    return res.json({ code: 401, msg: '账号或密码错误', data: null });
  }
  
  if (member.status === 0) {
    return res.json({ code: 403, msg: '账号已被禁用', data: null });
  }
  
  // bcrypt 验证密码
  if (!bcrypt.compareSync(password, member.password)) {
    return res.json({ code: 401, msg: '账号或密码错误', data: null });
  }
  
  // 更新登录信息
  const prevLogin = db.prepare('SELECT last_login_at FROM member WHERE id = ?').get(member.id);
  db.prepare(`
    UPDATE member SET last_login_ip = ?, last_login_at = datetime('now')
    WHERE id = ?
  `).run(req.ip, member.id);

  // comeback_bomb 钩子（J28：7 天未登录回访 → MX$30，一次/30 天；用更新前旧值判定）
  try {
    require('../lib/campaigns').modules.comeback_bomb.handler({ db, memberId: member.id, prevLastLoginAt: prevLogin ? prevLogin.last_login_at : null })
      .then((r) => { if (r.ok) console.log('[comeback] granted', r.granted); }).catch(() => {});
  } catch (e) { /* ignore */ }

  const token = generateToken(member.id, member.mobile);
  
  delete member.password;
  res.json({ 
    code: 200, 
    msg: '登录成功', 
    data: { token, member: { id: member.id, nickname: member.nickname, avatar: member.avatar, mobile: member.mobile } }
  });
});

// ==================== 账号注册 ====================
router.post('/account_register', (req, res) => {
  const { account, password, invite_code, code } = req.body;
  
  if (!account || !password) {
    return res.json({ code: 400, msg: '账号和密码不能为空', data: null });
  }
  
  // 验证密码强度
  if (password.length < 6) {
    return res.json({ code: 400, msg: '密码长度不能少于6位', data: null });
  }
  
  const db = getDB();
  
  // 检查账号是否已存在
  const existing = db.prepare('SELECT id FROM member WHERE mobile = ? OR email = ? OR username = ?').get(account, account, account);
  if (existing) {
    return res.json({ code: 400, msg: '账号已存在', data: null });
  }
  
  // 加密密码
  const hashedPassword = bcrypt.hashSync(password, 10);
  
  // 生成邀请码
  const newInviteCode = 'INV' + Date.now().toString(36).toUpperCase();
  
  // 查找邀请人
  let inviter_id = null;
  if (invite_code) {
    const inviter = db.prepare('SELECT id FROM member WHERE invite_code = ?').get(invite_code);
    if (inviter) inviter_id = inviter.id;
  }
  
  const regCountry = require('../lib/currency').countryFromReq(req);
  const result = db.prepare(`
    INSERT INTO member (mobile, email, username, password, invite_code, inviter_id, register_ip, country_code)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(account, account, account, hashedPassword, newInviteCode, inviter_id, req.ip, regCountry);
  try { require('../lib/currency').applyMemberCurrency(db, result.lastInsertRowid, regCountry); } catch (e) { console.error('[register-currency]', e.message); }
  
  res.json({ code: 200, msg: '注册成功', data: { id: result.lastInsertRowid } });
});

// ==================== 重置密码（R4-P0-02: 必须校验验证码） ====================
router.post('/account_reset_password', (req, res) => {
  const { account, code, new_password } = req.body;
  
  if (!account || !code || !new_password) {
    return res.json({ code: 400, msg: '请填写完整信息', data: null });
  }
  
  // 验证密码强度
  if (new_password.length < 6) {
    return res.json({ code: 400, msg: '密码长度不能少于6位', data: null });
  }
  
  const db = getDB();
  
  // 查找用户
  const member = db.prepare('SELECT id, mobile, email FROM member WHERE mobile = ? OR email = ? OR username = ?')
    .get(account, account, account);
  if (!member) {
    return res.json({ code: 404, msg: '账号不存在', data: null });
  }
  
  // 验证验证码
  const codeResult = verifyCode(account, 'reset_password', code);
  if (!codeResult.valid) {
    return res.json({ code: 400, msg: codeResult.msg, data: null });
  }
  
  // 加密新密码
  const hashedPassword = bcrypt.hashSync(new_password, 10);
  
  // 更新密码
  db.prepare('UPDATE member SET password = ? WHERE id = ?').run(hashedPassword, member.id);
  
  res.json({ code: 200, msg: '重置成功', data: null });
});

// ==================== 邮箱验证码登录 ====================
router.post('/email_code_login', (req, res) => {
  const { email, code } = req.body;
  
  if (!email || !code) {
    return res.json({ code: 400, msg: '邮箱和验证码不能为空', data: null });
  }
  
  const db = getDB();
  
  const member = db.prepare('SELECT * FROM member WHERE email = ?').get(email);
  if (!member) {
    return res.json({ code: 404, msg: '邮箱未注册', data: null });
  }
  
  if (member.status === 0) {
    return res.json({ code: 403, msg: '账号已被禁用', data: null });
  }
  
  // 验证验证码
  const codeResult = verifyCode(email, 'email_login', code);
  if (!codeResult.valid) {
    return res.json({ code: 400, msg: codeResult.msg, data: null });
  }
  
  const token = generateToken(member.id, member.mobile);
  
  res.json({ code: 200, msg: '登录成功', data: { token, member: { id: member.id, nickname: member.nickname, avatar: member.avatar } } });
});

// ==================== 邮箱密码登录 ====================
router.post('/email_password_login', loginLimiter, (req, res) => {
  const { email, password } = req.body;
  
  if (!email || !password) {
    return res.json({ code: 400, msg: '邮箱和密码不能为空', data: null });
  }
  
  const db = getDB();
  
  const member = db.prepare('SELECT * FROM member WHERE email = ?').get(email);
  if (!member) {
    return res.json({ code: 401, msg: '邮箱或密码错误', data: null });
  }
  
  if (member.status === 0) {
    return res.json({ code: 403, msg: '账号已被禁用', data: null });
  }
  
  // bcrypt 验证密码
  if (!bcrypt.compareSync(password, member.password)) {
    return res.json({ code: 401, msg: '邮箱或密码错误', data: null });
  }
  
  const token = generateToken(member.id, member.mobile);
  
  res.json({ code: 200, msg: '登录成功', data: { token, member: { id: member.id, nickname: member.nickname, avatar: member.avatar } } });
});

// ==================== 邮箱密码注册 ====================
router.post('/email_password_register', (req, res) => {
  const { email, password, code } = req.body;
  
  if (!email || !password) {
    return res.json({ code: 400, msg: '邮箱和密码不能为空', data: null });
  }
  
  if (password.length < 6) {
    return res.json({ code: 400, msg: '密码长度不能少于6位', data: null });
  }
  
  const db = getDB();
  
  const existing = db.prepare('SELECT id FROM member WHERE email = ?').get(email);
  if (existing) {
    return res.json({ code: 400, msg: '邮箱已注册', data: null });
  }
  
  // 加密密码
  const hashedPassword = bcrypt.hashSync(password, 10);
  
  // 生成邀请码
  const newInviteCode = 'INV' + Date.now().toString(36).toUpperCase();
  
  const regCountry = require('../lib/currency').countryFromReq(req);
  const result = db.prepare(`
    INSERT INTO member (email, password, invite_code, register_ip, country_code)
    VALUES (?, ?, ?, ?, ?)
  `).run(email, hashedPassword, newInviteCode, req.ip, regCountry);
  try { require('../lib/currency').applyMemberCurrency(db, result.lastInsertRowid, regCountry); } catch (e) { console.error('[register-currency]', e.message); }
  
  res.json({ code: 200, msg: '注册成功', data: { id: result.lastInsertRowid } });
});

// ==================== 忘记密码（发送验证码） ====================
router.post('/forgot_password', (req, res) => {
  const { account } = req.body;
  
  if (!account) {
    return res.json({ code: 400, msg: '请填写账号', data: null });
  }
  
  const db = getDB();
  const member = db.prepare('SELECT id, mobile, email FROM member WHERE mobile = ? OR email = ? OR username = ?')
    .get(account, account, account);
  
  if (!member) {
    return res.json({ code: 404, msg: '账号不存在', data: null });
  }
  
  // 生成验证码
  const code = generateCode();
  const key = `reset_password:${account}`;
  
  // 存储验证码（10分钟有效）
  codeStore.set(key, {
    code,
    expires: Date.now() + 10 * 60 * 1000,
    attempts: 0,
    used: false,
  });
  
  // 发送验证码
  sendCode(account, 'reset_password', code);
  
  res.json({ code: 200, msg: '验证码已发送', data: null });
});

// ==================== Google 登录（未实现） ====================
router.post('/google_ticket_login', (req, res) => {
  res.json({ code: 501, msg: 'Google 登录未实现', data: null });
});

// ==================== H5 微信登录（未实现） ====================
router.post('/h5_wx_login', (req, res) => {
  res.json({ code: 501, msg: '微信登录未实现', data: null });
});

// ==================== 手机登录（需验证码） ====================
router.post('/mobile_login', (req, res) => {
  const { mobile, code } = req.body;
  
  if (!mobile || !code) {
    return res.json({ code: 400, msg: '手机号和验证码不能为空', data: null });
  }
  
  const db = getDB();
  
  const member = db.prepare('SELECT * FROM member WHERE mobile = ?').get(mobile);
  if (!member) {
    return res.json({ code: 404, msg: '手机号未注册', data: null });
  }
  
  if (member.status === 0) {
    return res.json({ code: 403, msg: '账号已被禁用', data: null });
  }
  
  // 验证验证码
  const codeResult = verifyCode(mobile, 'mobile_login', code);
  if (!codeResult.valid) {
    return res.json({ code: 400, msg: codeResult.msg, data: null });
  }
  
  const token = generateToken(member.id, member.mobile);
  
  res.json({ code: 200, msg: '登录成功', data: { token, member: { id: member.id, nickname: member.nickname, avatar: member.avatar } } });
});

// ==================== 小程序登录（未实现） ====================
router.post('/mp_wechat_login', (req, res) => {
  res.json({ code: 501, msg: '小程序登录未实现', data: null });
});

// ==================== 发送邮箱验证码 ====================
router.post('/send_email_code', (req, res) => {
  const { email, type = 'login' } = req.body;
  
  if (!email) {
    return res.json({ code: 400, msg: '请填写邮箱', data: null });
  }
  
  // 生成验证码
  const code = generateCode();
  const key = `${type}:${email}`;
  
  // 存储验证码（10分钟有效）
  codeStore.set(key, {
    code,
    expires: Date.now() + 10 * 60 * 1000,
    attempts: 0,
    used: false,
  });
  
  // 发送验证码
  sendCode(email, type, code);
  
  res.json({ code: 200, msg: '验证码已发送', data: null });
});

// ==================== 发送短信（未实现） ====================
router.post('/send_sms', (req, res) => {
  res.json({ code: 501, msg: '短信发送未实现', data: null });
});

module.exports = router;
