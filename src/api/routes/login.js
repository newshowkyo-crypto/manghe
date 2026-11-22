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

// ==================== 发送短信（H05：通道抽象+频控+hash 落库） ====================
router.post('/send_sms', (req, res) => {
  try {
    const db = getDB();
    const mobile = String((req.body || {}).mobile || '').trim();
    if (!/^1\d{10}$/.test(mobile) && !/^\+?5?2?1?\d{10,11}$/.test(mobile.replace(/\s/g, ''))) {
      return res.json({ code: 422, msg: 'ERR_BAD_MOBILE', data: null });
    }
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
    const now = Date.now();
    // 频控：同手机号 60s 内 1 条 / 24h 内 10 条
    const last = db.prepare("SELECT created_at FROM sms_code_log WHERE mobile = ? ORDER BY id DESC LIMIT 1").get(mobile);
    if (last) {
      const age = now - new Date(last.created_at.includes('T') ? last.created_at : last.created_at.replace(' ', 'T') + 'Z').getTime();
      if (age < 60000) return res.json({ code: 429, msg: 'ERR_SMS_COOLDOWN: espere 60s', data: null });
    }
    const dayCount = db.prepare("SELECT count(*) c FROM sms_code_log WHERE mobile = ? AND created_at >= datetime('now', '-1 day')").get(mobile).c;
    if (dayCount >= 10) return res.json({ code: 429, msg: 'ERR_SMS_DAILY_LIMIT', data: null });
    const sms = require('../services/sms');
    const cfg = sms.config();
    const code = sms.generateCode();
    const codeHash = crypto.createHash('sha256').update(code + '|' + mobile).digest('hex');
    const expires = new Date(now + 10 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO sms_code_log (mobile, code_hash, purpose, expires_at, ip, created_at)
                VALUES (?, ?, 'login', ?, ?, datetime('now'))`).run(mobile, codeHash, expires, ip);
    sms.send(mobile, code).catch((e) => console.error('[send_sms]', e.message));
    // MOCK 态回显（仅 SMS_PROVIDER=mock；真实通道绝不回显——MOCK 纪律）
    if (cfg.mock) return res.json({ code: 200, msg: 'success', data: { mock_code: code, mock: true } });
    return res.json({ code: 200, msg: 'Código enviado', data: null });
  } catch (e) {
    console.error('[send_sms]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// ==================== 验证码登录（H05） ====================
router.post('/sms_login', (req, res) => {
  try {
    const db = getDB();
    const { mobile, code, adult_confirmed } = req.body || {};
    const m = String(mobile || '').trim();
    if (!m || !code) return res.json({ code: 422, msg: 'ERR_PARAMS', data: null });
    if (adult_confirmed !== true) return res.json({ code: 422, msg: 'ERR_ADULT_REQUIRED: confirma ser mayor de 18 años', data: null });
    const row = db.prepare("SELECT * FROM sms_code_log WHERE mobile = ? AND purpose = 'login' ORDER BY id DESC LIMIT 1").get(m);
    if (!row || row.used) return res.json({ code: 422, msg: 'ERR_CODE_INVALID', data: null });
    if (row.attempts >= 5) return res.json({ code: 422, msg: 'ERR_CODE_LOCKED', data: null });
    if (new Date(row.expires_at.includes('T') ? row.expires_at : row.expires_at.replace(' ', 'T') + 'Z').getTime() < Date.now()) {
      return res.json({ code: 422, msg: 'ERR_CODE_EXPIRED', data: null });
    }
    const hash = crypto.createHash('sha256').update(String(code) + '|' + m).digest('hex');
    if (hash !== row.code_hash) {
      db.prepare('UPDATE sms_code_log SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      return res.json({ code: 422, msg: 'ERR_CODE_WRONG', data: null });
    }
    db.prepare('UPDATE sms_code_log SET used = 1 WHERE id = ?').run(row.id); // 单次消费（原子）
    const member = db.prepare('SELECT * FROM member WHERE mobile = ?').get(m);
    if (!member) return res.json({ code: 422, msg: 'ERR_NOT_REGISTERED: registra una cuenta primero', data: null });
    if (member.status !== 1) return res.json({ code: 403, msg: 'Cuenta deshabilitada', data: null });
    const token = jwt.sign({ id: member.id, mobile: m, auth_state: require('../lib/session-state').fingerprint('member', { id: member.id, password: member.password }, JWT_SECRET) }, JWT_SECRET, { expiresIn: '7d' }); // H05：对齐既有签发形状
    return res.json({ code: 200, msg: 'success', data: { token, id: member.id, mobile: m } });
  } catch (e) {
    console.error('[sms_login]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

module.exports = router;
