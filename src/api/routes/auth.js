const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDB } = require('../lib/db');
const { createLoginRateLimiter } = require('../lib/security');
const {fingerprint}=require('../lib/session-state');
const { normalizeMxPhone } = require('../lib/mx-phone');
const { featureRetired } = require('../lib/feature-retired');

const router = express.Router();
const JWT_SECRET = require('../lib/secret').resolveJwtSecret();

// 登录速率限制：15分钟内最多5次尝试
const loginLimiter = createLoginRateLimiter(900000, 5);

// 注册（LOOP-K N18 / G-50：注册入口关停——验证码登录即注册，见 /api/login/sms_login）
router.post('/register', featureRetired);

// 登录
router.post('/login', loginLimiter, (req, res) => {
  const { password } = req.body;
  const norm = normalizeMxPhone(String((req.body || {}).mobile || '').trim(), { allowTestNumber: true });
  if (!norm.ok) {
    return res.json({ code: 400, msg: 'El número de celular y la contraseña son obligatorios.' });
  }
  const mobile = norm.phone;

  if (!mobile || !password) {
    return res.json({ code: 400, msg: 'El número de celular y la contraseña son obligatorios.' });
  }

  const db = getDB();
  const user = db.prepare(`
    SELECT id, mobile, password, nickname, avatar, balance, integral, status, self_excluded_at, self_excluded_until
    FROM member WHERE mobile = ?
  `).get(mobile);
  
  if (!user) {
    return res.json({ code: 400, msg: 'El usuario no existe.' });
  }
  
  if (user.status === 0) {
    return res.json({ code: 403, msg: 'La cuenta está desactivada.' });
  }

  // LOOP-K N24（G-55）：自助排除生效中拒绝登录
  if (require('../lib/self-exclusion').isSelfExcluded(user)) {
    return res.status(403).json({ code: 403, msg: require('../lib/self-exclusion').selfExclusionMsg(user) });
  }

  if (!bcrypt.compareSync(password, user.password)) {
    return res.json({ code: 400, msg: 'Contraseña incorrecta.' });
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
    msg: 'Inicio de sesión exitoso.',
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
    return res.json({ code: 401, msg: 'Tu sesión ha expirado. Inicia sesión de nuevo.' });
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
      return res.json({ code: 404, msg: 'El usuario no existe.' });
    }
    
    res.json({ code: 200, data: user });
  } catch (err) {
    res.json({ code: 401, msg: 'Token no válido.' });
  }
});

module.exports = router;
