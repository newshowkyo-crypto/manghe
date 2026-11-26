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

function normalizeMemberCurrency(db, memberId) {
  const row = db.prepare('SELECT currency_code FROM member WHERE id = ?').get(memberId);
  const code = typeof row?.currency_code === 'string' ? row.currency_code.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : 'CNY';
}

// ==================== 地址管理 ====================
const addressHandlers = require('./address')
const addressCreate = addressHandlers.stack.find((layer) => layer.route?.path === '/create' && layer.route.methods.post)?.route.stack.at(-1).handle
const addressUpdate = addressHandlers.stack.find((layer) => layer.route?.path === '/update/:id' && layer.route.methods.put)?.route.stack.at(-1).handle
const addressDelete = addressHandlers.stack.find((layer) => layer.route?.path === '/delete/:id' && layer.route.methods.delete)?.route.stack.at(-1).handle
router.get('/address/list', (req, res) => addressHandlers.stack.find((layer) => layer.route?.path === '/list')?.route.stack.at(-1).handle(req, res))
router.get('/address/detail/:id', (req, res) => addressHandlers.stack.find((layer) => layer.route?.path === '/detail/:id')?.route.stack.at(-1).handle(req, res))
router.post('/address/create', addressCreate)
router.put('/address/update/:id', addressUpdate)
router.delete('/address/delete/:id', addressDelete)
router.get('/my_address', (req, res) => addressHandlers.stack.find((layer) => layer.route?.path === '/list')?.route.stack.at(-1).handle(req, res))
router.post('/add_address', addressCreate)
router.post('/edit_address', (req, res) => addressUpdate({ ...req, params: { id: req.body.id }, body: req.body }, res))
router.post('/delete_address', (req, res) => addressDelete({ ...req, params: { id: req.body.id } }, res))

// ==================== 账号安全 ====================
router.get('/security', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const member = db.prepare('SELECT id, mobile, email, username, nickname, avatar, gender, has_password FROM member WHERE id = ?').get(memberId);
  if (!member) {
    return res.json({ code: 404, msg: 'El usuario no existe.', data: null });
  }
  res.json({ code: 200, msg: 'success', data: member });
});

// 自助排除提交（LOOP-K N24 / G-55 / 红线 8）：期限三选一，提交后立即生效；排除期内不提供任何解除途径
router.post('/self_exclusion', (req, res) => {
  const memberId = req.user.id;
  const { period } = req.body || {};
  const db = getDB();
  if (!['30d', '90d', 'permanent'].includes(period)) {
    return res.json({ code: 422, msg: 'ERR_BAD_PERIOD: elige 30 días, 90 días o permanente', data: null });
  }
  const member = db.prepare('SELECT id, self_excluded_at, self_excluded_until FROM member WHERE id = ?').get(memberId);
  if (!member) return res.json({ code: 404, msg: 'El usuario no existe.', data: null });
  if (require('../lib/self-exclusion').isSelfExcluded(member)) {
    // 排除期内重复提交被拒，截止时间不得缩短或取消
    return res.json({ code: 409, msg: 'ERR_ALREADY_EXCLUDED: tu cuenta ya está en exclusión voluntaria', data: null });
  }
  const at = new Date().toISOString();
  const until = period === 'permanent' ? null : new Date(Date.now() + (period === '30d' ? 30 : 90) * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE member SET self_excluded_at = ?, self_excluded_until = ? WHERE id = ?').run(at, until, memberId);
  res.json({ code: 200, msg: 'success', data: { self_excluded_at: at, self_excluded_until: until } });
});

// 首次设置密码（LOOP-K N18 / G-59）：验证码登录的账户没有旧密码——凭当前令牌即可设置，
// 只对 has_password = 0 的账户生效；成功后返回新令牌（令牌绑定口令哈希，不返回当前会话会立即失效）
router.post('/set_password', (req, res) => {
  const memberId = req.user.id;
  const { new_password } = req.body || {};
  const db = getDB();
  if (!new_password || String(new_password).length < 6) {
    return res.json({ code: 422, msg: 'ERR_PASSWORD_WEAK: la contraseña debe tener al menos 6 caracteres', data: null });
  }
  const member = db.prepare('SELECT id, password, has_password FROM member WHERE id = ?').get(memberId);
  if (!member) {
    return res.json({ code: 404, msg: 'El usuario no existe.', data: null });
  }
  if (member.has_password === 1) {
    return res.json({ code: 409, msg: 'ERR_PASSWORD_ALREADY_SET: la contraseña ya fue configurada, usa cambiar contraseña', data: null });
  }
  const hashed = bcrypt.hashSync(String(new_password), 10);
  db.prepare('UPDATE member SET password = ?, has_password = 1 WHERE id = ?').run(hashed, memberId);
  const token = require('jsonwebtoken').sign(
    { id: memberId, role: 'member', auth_state: require('../lib/session-state').fingerprint('member', { id: memberId, password: hashed }, process.env.JWT_SECRET) },
    process.env.JWT_SECRET, { expiresIn: '7d' }
  );
  res.json({ code: 200, msg: 'success', data: { token } });
});

router.post('/change_password', (req, res) => {
  const memberId = req.user.id;
  const { old_password, new_password } = req.body;
  const db = getDB();
  
  if (!old_password || !new_password) {
    return res.json({ code: 400, msg: 'La contraseña actual y la nueva son obligatorias.', data: null });
  }
  if (new_password.length < 6) {
    return res.json({ code: 400, msg: 'La nueva contraseña debe tener al menos 6 caracteres.', data: null });
  }
  
  const member = db.prepare('SELECT password FROM member WHERE id = ?').get(memberId);
  if (!member || !bcrypt.compareSync(old_password, member.password)) {
    return res.json({ code: 400, msg: 'La contraseña actual es incorrecta.', data: null });
  }
  
  const hashedPassword = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE member SET password = ? WHERE id = ?').run(hashedPassword, memberId);
  res.json({ code: 200, msg: 'Modificado correctamente.', data: null });
});

// ==================== 实名认证（本站已退役，改用 /api/user/kyc） ====================
router.get('/auth_status', require('../lib/feature-retired').featureRetired);
router.post('/real_name_auth', require('../lib/feature-retired').featureRetired);

// ==================== 余额记录（LOOP-K N22/v1.4：读旧余额流水 money_log——冻结体系，G-01/G-54 关停） ====================
router.get('/balance_records', require('../lib/feature-retired').featureRetired);

// 兼容原版路径（LOOP-K N22/v1.4：同上关停；注意 member.js 的同名路由会先挂载生效，此处一并 410 以防回归）
router.get('/money_log', require('../lib/feature-retired').featureRetired);

router.get('/withdrawal_log', require('../lib/feature-retired').featureRetired);

// ==================== 消息中心（LOOP-K N22/N21 F10：上游消息中心无站内入口，随清单关闭） ====================
router.get('/message/list', require('../lib/feature-retired').featureRetired);

router.post('/message/read', require('../lib/feature-retired').featureRetired);

router.post('/message/read_all', require('../lib/feature-retired').featureRetired);

router.delete('/message/delete/:id', require('../lib/feature-retired').featureRetired);

router.post('/message/clear_all', require('../lib/feature-retired').featureRetired);

// ==================== 会员信息（LOOP-K N22/N21 U12：上游资料页含换绑手机流程已关——整页随清单移除；资料编辑留待审查项 E） ====================
router.get('/get_user_info', require('../lib/feature-retired').featureRetired);

router.post('/change_info', require('../lib/feature-retired').featureRetired);

// ==================== 我的卡片 ====================
router.get('/get_my_card', (req, res) => {
  const memberId = req.user.id;
  const db = getDB();
  const cards = db.prepare('SELECT * FROM member_card WHERE member_id = ?').all(memberId);
  res.json({ code: 200, msg: 'success', data: cards });
});

// ==================== 我的优惠券 ====================
// ==================== 我的优惠券（LOOP-K N22/N21 M5：上游优惠券体系关闭，G-54） ====================
router.get('/get_my_coupon', require('../lib/feature-retired').featureRetired);

// ==================== 我的团队（LOOP-K N22/N21 U11：上游团队页无入口；裂变明细在邀请页，G-23） ====================
router.get('/get_my_team', require('../lib/feature-retired').featureRetired);

// ==================== 签到（LOOP-K N02：上游签到写冻结字段，G-22 关停） ====================
router.get('/get_qiandao_set_list', require('../lib/feature-retired').featureRetired);
router.post('/qiandao', require('../lib/feature-retired').featureRetired);

// ==================== 每日金额（LOOP-K N22/v1.4：读旧余额流水 money_log——冻结体系，G-01/G-54 关停） ====================
router.get('/get_day_money', require('../lib/feature-retired').featureRetired);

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

// ==================== 绑定邀请码（LOOP-K N18 / G-53：一次性，仅未绑定时可补填） ====================
router.post('/bind_invite_code', (req, res) => {
  const memberId = req.user.id;
  const { invite_code } = req.body;
  const db = getDB();

  const me = db.prepare('SELECT inviter_id FROM member WHERE id = ?').get(memberId);
  const rel = db.prepare('SELECT id FROM agency_relation WHERE member_id = ?').get(memberId);
  if ((me && me.inviter_id) || rel) {
    return res.json({ code: 409, msg: 'ERR_INVITE_ALREADY_BOUND: tu cuenta ya tiene un código de invitación vinculado', data: null });
  }

  const agency = require('../lib/agency');
  const parent = agency.resolveReferrer(db, invite_code);
  if (!parent) {
    return res.json({ code: 404, msg: 'ERR_INVITE_INVALID: código de invitación no válido', data: null });
  }
  if (parent.id === memberId) {
    return res.json({ code: 422, msg: 'ERR_INVITE_SELF: no puedes usar tu propio código', data: null });
  }
  const bound = agency.bindRelation(db, memberId, invite_code);
  if (!bound.bound) {
    return res.json({ code: 422, msg: 'ERR_INVITE_BIND_FAILED: no se pudo vincular el código de invitación', data: null });
  }
  db.prepare('UPDATE member SET inviter_id = ? WHERE id = ?').run(parent.id, memberId);
  res.json({ code: 200, msg: 'success', data: null });
});

// ==================== 绑定手机（LOOP-K N18 / G-53：本站不提供换绑手机号，关停） ====================
router.post('/bind_mobile', require('../lib/feature-retired').featureRetired);

// ==================== CDK 兑换（LOOP-K N02：CDK 奖励写冻结字段，G-22 关停） ====================
router.post('/cdkey', require('../lib/feature-retired').featureRetired);

// ==================== 账号删除 ====================
router.post('/request_account_delete', (req, res) => {
  res.json({ code: 200, msg: 'Solicitud enviada.', data: null });
});

router.post('/cancel_account_delete', (req, res) => {
  res.json({ code: 200, msg: 'Cancelado correctamente.', data: null });
});

router.post('/request_data_export', (req, res) => {
  res.json({ code: 200, msg: 'Solicitud enviada.', data: null });
});

// ==================== 更新隐私偏好 ====================
router.post('/update_privacy_preferences', (req, res) => {
  res.json({ code: 200, msg: 'Actualizado correctamente.', data: null });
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
    return res.json({ code: 400, msg: 'El ID del cupón es obligatorio.', data: null });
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
    res.json({ code: 200, msg: 'Reclamado correctamente.', data: { id } });
  } catch (e) {
    if (e.message === 'COUPON_NOT_FOUND') {
      return res.json({ code: 404, msg: 'El cupón no existe.', data: null });
    }
    if (e.message === 'COUPON_NOT_STARTED') {
      return res.json({ code: 400, msg: 'El cupón aún no está vigente.', data: null });
    }
    if (e.message === 'COUPON_EXPIRED') {
      return res.json({ code: 400, msg: 'El cupón expiró.', data: null });
    }
    if (e.message === 'COUPON_LIMIT_REACHED') {
      return res.json({ code: 400, msg: 'Alcanzaste el límite de reclamaciones.', data: null });
    }
    console.error('[receive_coupon]', e.message);
    res.json({ code: 500, msg: 'No se pudo reclamar.', data: null });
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

// ==================== 钱包流水（LOOP-K N05 / G-77）：只读，只返回本人，不返回 meta_json ====================
router.get('/wallet_ledger', (req, res) => {
  const db = getDB();
  const memberId = req.user.id;
  const { pool } = req.query;
  let page = Number(req.query.page || 1);
  let limit = Number(req.query.limit || 20);
  if (!Number.isSafeInteger(page) || page < 1) page = 1;
  if (!Number.isSafeInteger(limit) || limit < 1) limit = 20;
  if (limit > 50) limit = 50;
  if (pool !== undefined && pool !== 'balance' && pool !== 'prize_cash') {
    return res.json({ code: 400, msg: 'ERR_BAD_POOL: pool debe ser balance o prize_cash', data: null });
  }
  const where = pool ? 'WHERE member_id = ? AND pool = ?' : 'WHERE member_id = ?';
  const args = pool ? [memberId, pool] : [memberId];
  const total = db.prepare(`SELECT COUNT(*) c FROM mx_wallet_ledger ${where}`).get(...args).c;
  const list = db.prepare(`SELECT id, pool, direction, amount_cents, source, biz_ref, balance_after_cents, created_at
    FROM mx_wallet_ledger ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  res.json({ code: 200, msg: 'success', data: { total, page, limit, list } });
});

// ==================== MX 双余额 wallet（任务卡 J15 / API规格 §2）====================
// 实际挂载路径 /api/member/wallet（member-ext 挂载于 /api/member，见 index.js）；
// 数据面 = lib/wallet.js（balance_mx 分 / prize_cash 分，唯一资金入口）
router.get('/wallet', (req, res) => {
  const m = getDB().prepare('SELECT balance_mx, prize_cash, currency_code FROM member WHERE id = ?').get(req.user.id);
  if (!m) return res.json({ code: 404, msg: 'El usuario no existe.', data: null });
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
