/**
 * 原版 H5 login 路由（R4-P0-02 修复）
 *
 * LOOP-K N18（G-50/G-57/G-58）：
 * - 本站只保留 send_sms 与 sms_login 两条路径；验证码登录即注册（G-50）
 * - 其余 12 条旧登录/注册入口按 G-02(b) 关停（featureRetired）
 * - 手机号规范化统一走 lib/mx-phone.js（G-58）
 * 修复：
 * - 全部登录/注册/改密/重置复用 bcrypt + JWT
 * - 验证码绑定账户/用途/有效期/次数/单次使用
 * - 未验证任何路径不能写密码
 * - 不日志输出凭据
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { getDB } = require('../lib/db');
const { createLoginRateLimiter } = require('../lib/security');
const { normalizeMxPhone } = require('../lib/mx-phone');
const { featureRetired } = require('../lib/feature-retired');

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

// ==================== 关停入口（LOOP-K N18 / G-57：账号、邮箱、微信、谷歌、找回密码等一律 410） ====================
router.post('/account_login', featureRetired);
router.post('/account_register', featureRetired);
router.post('/account_reset_password', featureRetired);
router.post('/email_code_login', featureRetired);
router.post('/email_password_login', featureRetired);
router.post('/email_password_register', featureRetired);
router.post('/forgot_password', featureRetired);
router.post('/google_ticket_login', featureRetired);
router.post('/h5_wx_login', featureRetired);
router.post('/mobile_login', featureRetired);
router.post('/mp_wechat_login', featureRetired);
router.post('/send_email_code', featureRetired);

// ==================== 发送短信（H05：通道抽象+频控+hash 落库；N18：G-58 规范化 + G-93 生产禁模拟态） ====================
router.post('/send_sms', async (req, res) => {
  try {
    const db = getDB();
    const raw = String((req.body || {}).mobile || '').trim();
    const norm = normalizeMxPhone(raw, { allowTestNumber: true });
    if (!norm.ok) return res.json({ code: 422, msg: norm.code, data: null });
    const mobile = norm.phone;
    const sms = require('../services/sms');
    const cfg = sms.config();
    // N18 需求 9（G-93 运行时兜底）：生产环境短信是模拟态（含凭证不齐的静默降级）时拒绝——
    // 模拟态会把验证码原样回显给调用方，一旦降级任何人都能登入任意手机号的账户
    if (process.env.NODE_ENV === 'production' && cfg.mock) {
      return res.json({ code: 503, msg: 'ERR_SMS_MOCK_IN_PROD: SMS no disponible, contacte a soporte', data: null });
    }
    if (cfg.unavailable) return res.json({ code: 503, msg: 'ERR_SMS_NOT_READY: SMS no disponible', data: null });
    const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
    const now = Date.now();
    // 频控：同手机号 60s 内 1 条 / 24h 内 10 条（用规范化后的号码统计）
    const last = db.prepare("SELECT created_at FROM sms_code_log WHERE mobile = ? ORDER BY id DESC LIMIT 1").get(mobile);
    if (last) {
      const age = now - new Date(last.created_at.includes('T') ? last.created_at : last.created_at.replace(' ', 'T') + 'Z').getTime();
      if (age < 60000) return res.json({ code: 429, msg: 'ERR_SMS_COOLDOWN: espere 60s', data: null });
    }
    const dayCount = db.prepare("SELECT count(*) c FROM sms_code_log WHERE mobile = ? AND created_at >= datetime('now', '-1 day')").get(mobile).c;
    if (dayCount >= 10) return res.json({ code: 429, msg: 'ERR_SMS_DAILY_LIMIT', data: null });
    const code = sms.generateCode();
    const codeHash = crypto.createHash('sha256').update(code + '|' + mobile).digest('hex');
    const expires = new Date(now + 10 * 60 * 1000).toISOString();
    const attempt = db.prepare(`INSERT INTO sms_code_log (mobile, code_hash, purpose, expires_at, ip, created_at)
                VALUES (?, ?, 'login', ?, ?, datetime('now'))`).run(mobile, codeHash, expires, ip);
    const delivery = sms.send(mobile, code);
    if (cfg.mock) return res.json({ code: 200, msg: 'success', data: { mock_code: code, mock: true } });
    const sent = await delivery.catch(() => null);
    if (!sent?.ok) {
      db.prepare('UPDATE sms_code_log SET used=1 WHERE id=?').run(attempt.lastInsertRowid);
      return res.json({ code: 503, msg: 'ERR_SMS_SEND_FAILED: No se pudo enviar el código', data: null });
    }
    return res.json({ code: 200, msg: 'Código enviado', data: null });
  } catch (e) {
    console.error('[send_sms]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

// ==================== 验证码登录即注册（H05 / N18 G-50） ====================
router.post('/sms_login', (req, res) => {
  try {
    const db = getDB();
    const { code, adult_confirmed } = req.body || {};
    const norm = normalizeMxPhone(String((req.body || {}).mobile || '').trim(), { allowTestNumber: true });
    if (!norm.ok) return res.json({ code: 422, msg: norm.code, data: null });
    const m = norm.phone;
    if (!m || !code) return res.json({ code: 422, msg: 'ERR_PARAMS', data: null });
    if (adult_confirmed !== true) return res.json({ code: 422, msg: 'ERR_ADULT_REQUIRED: confirma ser mayor de 18 años', data: null });
    const smsCfg = require('../services/sms').config();
    // N18 需求 9：生产环境模拟态一律失败，不建号、不消费验证码
    if (smsCfg.unavailable || (process.env.NODE_ENV === 'production' && smsCfg.mock)) {
      return res.json({ code: 503, msg: 'ERR_SMS_MOCK_IN_PROD: SMS no disponible, contacte a soporte', data: null });
    }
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
    let member = db.prepare('SELECT * FROM member WHERE mobile = ?').get(m);
    if (!member) {
      // G-50：验证码正确即注册（年龄声明已在校验层强制——adult_confirmed !== true 已被拒绝）
      const created = createMemberWithHooks(db, req, m);
      if (!created.ok) return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
      member = db.prepare('SELECT * FROM member WHERE id = ?').get(created.id);
    }
    if (member.status !== 1) return res.json({ code: 403, msg: 'Cuenta deshabilitada', data: null });
    // LOOP-K N24（G-55）：自助排除生效中拒绝登录（send_sms 不拦）
    if (require('../lib/self-exclusion').isSelfExcluded(member)) {
      return res.json({ code: 403, msg: require('../lib/self-exclusion').selfExclusionMsg(member), data: null });
    }
    db.prepare('UPDATE sms_code_log SET used = 1 WHERE id = ?').run(row.id); // 单次消费（建号成功后）
    const token = jwt.sign({ id: member.id, mobile: m, auth_state: require('../lib/session-state').fingerprint('member', { id: member.id, password: member.password }, JWT_SECRET) }, JWT_SECRET, { expiresIn: '7d' }); // H05：对齐既有签发形状
    return res.json({ code: 200, msg: 'success', data: { token, id: member.id, mobile: m } });
  } catch (e) {
    console.error('[sms_login]', e.message);
    return res.json({ code: 500, msg: 'Error interno del servidor', data: null });
  }
});

/**
 * N18：与 auth.js 注册钩子等价的建号路径（G-50）。
 * 写入 mobile（规范化后）、占位口令（G-59：随机不可猜串的 SHA-256，不以 $2 开头）、
 * invite_code、inviter_id、register_ip、country_code，再依次执行：
 * 币种锁定 → 归因绑定（click_id）→ 裂变绑定 → 欢迎奖 → CAPI Register。
 * 钩子失败不阻塞（沿用 auth.js:83 的 try/catch 并记日志）。邀请关系只在创建那一刻绑定。
 */
function createMemberWithHooks(db, req, phone) {
  const body = req.body || {};
  const invite_code = typeof body.invite_code === 'string' ? body.invite_code.trim() : '';
  const regCountry = require('../lib/currency').countryFromReq(req);
  const placeholder = crypto.createHash('sha256').update('placeholder:' + crypto.randomBytes(32).toString('hex')).digest('hex'); // 不以 $2 开头
  const newInviteCode = 'INV' + Date.now().toString(36).toUpperCase();
  let inviter_id = null;
  if (invite_code) {
    const inviter = db.prepare('SELECT id FROM member WHERE invite_code = ?').get(invite_code);
    if (inviter) inviter_id = inviter.id;
  }
  const info = db.prepare(`
    INSERT INTO member (mobile, password, has_password, invite_code, inviter_id, register_ip, country_code)
    VALUES (?, ?, 0, ?, ?, ?, ?)
  `).run(phone, placeholder, newInviteCode, inviter_id, req.ip, regCountry);
  const memberId = info.lastInsertRowid;
  try { require('../lib/currency').applyMemberCurrency(db, memberId, regCountry); } catch (e) { console.error('[register-currency]', e.message); }
  // 注册钩子（裂变绑定 + welcome 奖 + CAPI Register；try/catch 不阻塞登录）
  try {
    const agency = require('../lib/agency');
    let refForAgency = invite_code;
    const attribution = require('../lib/attribution');
    if (body.click_id) {
      const ar = attribution.bindMember(db, body.click_id, memberId);
      void ar;
      if (!refForAgency) {
        const arow = attribution.getAttribution(db, body.click_id);
        if (arow && arow.ref_code) refForAgency = arow.ref_code;
      }
    }
    agency.bindRelation(db, memberId, refForAgency);
    const { grantWelcome } = require('../lib/onboarding-sequence');
    grantWelcome(db, memberId);
    const capi = require('../services/capi');
    capi.emit(db, 'Register', { member_id: memberId, ip: req.ip, ua: req.headers['user-agent'] }).catch(() => {});
  } catch (e) { console.error('[register hooks]', e.message); }
  return { ok: true, id: memberId };
}

module.exports = router;
