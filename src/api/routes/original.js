/**
 * 原版 API 适配层
 *
 * 将内部服务转换为原版 {code:1,msg,data} 协议
 * 路径规范：/api/<controller>/<action>
 * 参数规范：lang（zh-CN/zh-TW/en-US/es-419/ja-JP）、page/limit
 *
 * 鉴权：
 * - 公开接口（common/*、blind_box/index、blind_box/detail）：无需鉴权
 * - 私有接口（member/*、order/*）：必须经 authMiddleware 验证身份
 *
 * R5-P1-01 修复：
 * - 移除固定 member_id = 1 的旁路
 * - 私有接口必须验证真实身份、实体归属
 * - 所有私有接口使用 req.user.id 而非硬编码
 */
const express = require('express');
const { getDB } = require('../lib/db');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const SUPPORTED_LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'es-ES', 'es-419', 'ja-JP', 'ko-KR', 'pt-BR', 'ar-AE'];
const DEFAULT_LOCALE = 'zh-CN';

function getLocale(req) {
  const lang = req.query.lang || req.headers['accept-language'] || DEFAULT_LOCALE;
  if (!lang) return DEFAULT_LOCALE;
  // 规范化：小写、去空格
  const normalized = String(lang).trim().toLowerCase();
  // 直接匹配
  if (SUPPORTED_LOCALES.includes(normalized)) return normalized;
  // 处理区域变体：zh-HK → zh-TW, es-MX → es-419, pt-PT → pt-BR
  if (normalized.startsWith('zh')) {
    return /tw|hk|mo|hant/.test(normalized) ? 'zh-TW' : 'zh-CN';
  }
  if (normalized.startsWith('es')) {
    return /es-es/.test(normalized) ? 'es-ES' : 'es-419';
  }
  if (normalized.startsWith('pt')) return 'pt-BR';
  if (normalized.startsWith('ja')) return 'ja-JP';
  if (normalized.startsWith('ko')) return 'ko-KR';
  if (normalized.startsWith('ar')) return 'ar-AE';
  if (normalized.startsWith('en')) return 'en-US';
  return DEFAULT_LOCALE;
}

function success(data = {}, msg = 'Consulta exitosa.') {
  return { code: 1, msg, data };
}

function failure(msg = 'Error en la operación. Intenta de nuevo.', data = '', url = 'javascript:history.back(-1);', wait = 3) {
  return { code: 0, msg, data, url, wait };
}

function unauthorized(msg = 'Inicia sesión para continuar.') {
  return { code: 401, msg };
}

// ==================== common 控制器（公开） ====================

// 获取站点配置
router.get('/common/config', (req, res) => {
  const db = getDB();
  const lang = getLocale(req);
  const config = db.prepare('SELECT * FROM sys_config WHERE id = 1').get();
  if (!config) return res.json(failure('El sitio no está configurado.'));
  res.json(success({
    site_name: config.site_name,
    site_logo: config.site_logo,
    default_currency: config.default_currency,
    supported_currencies: config.supported_currencies,
    lang,
  }));
});

// 获取首页轮播
router.get('/common/banner', (req, res) => {
  const db = getDB();
  const lang = getLocale(req);
  const list = db.prepare('SELECT * FROM banner WHERE status = 1 ORDER BY sort').all();
  res.json(success({ list, lang }));
});

// ==================== blind_box 控制器（公开） ====================

// 盲盒列表
router.get('/blind_box/index', (req, res) => {
  const { page = 1, limit = 20, type } = req.query;
  const lang = getLocale(req);
  const db = getDB();
  const offset = (page - 1) * limit;
  let where = 'WHERE status = 1';
  const params = [];
  if (type) { where += ' AND box_type = ?'; params.push(type); }
  const list = db.prepare(`
    SELECT id, name, cover_image, price, box_type, sales_count, is_hot, is_new
    FROM blind_box ${where} ORDER BY sort LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const count = db.prepare(`SELECT COUNT(*) c FROM blind_box ${where}`).get(...params).c;
  res.json(success({ list, count, page: +page, limit: +limit, lang }));
});

// 盲盒详情
router.get('/blind_box/detail', (req, res) => {
  const { id } = req.query;
  const lang = getLocale(req);
  if (!id) return res.json(failure('Falta el ID de la caja misteriosa.'));
  const db = getDB();
  const box = db.prepare('SELECT * FROM blind_box WHERE id = ? AND status = 1').get(id);
  if (!box) return res.json(failure('La caja misteriosa no existe.'));
  const goods = db.prepare('SELECT * FROM blind_box_goods WHERE box_id = ? AND status = 1').all(id);
  res.json(success({ ...box, goods, lang }));
});

// ==================== member 控制器（私有，需鉴权） ====================

// 会员信息
router.get('/member/info', authMiddleware, (req, res) => {
  const db = getDB();
  const member = db.prepare(`
    SELECT id, mobile, nickname, avatar, balance, integral, commission_income
    FROM member WHERE id = ?
  `).get(req.user.id);
  if (!member) return res.json(failure('El usuario no existe.'));
  // LOOP-K N02（G-01）：冻结字段恒返回 0，字段名保留
  member.balance = 0; member.integral = 0; member.commission_income = 0;
  res.json(success(member));
});

// 余额明细
router.get('/member/balance_log', authMiddleware, (req, res) => {
  const { page = 1, limit = 20 } = req.query;
  const db = getDB();
  const offset = (page - 1) * limit;
  const list = db.prepare(`
    SELECT * FROM money_log WHERE member_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?
  `).all(req.user.id, limit, offset);
  const count = db.prepare('SELECT COUNT(*) c FROM money_log WHERE member_id = ?').get(req.user.id).c;
  res.json(success({ list, count, page: +page, limit: +limit }));
});

// ==================== order 控制器（私有，需鉴权） ====================

// 订单列表
router.get('/order/index', authMiddleware, (req, res) => {
  const { page = 1, limit = 20, status } = req.query;
  const db = getDB();
  const offset = (page - 1) * limit;
  let where = 'WHERE o.member_id = ?';
  const params = [req.user.id];
  if (status !== undefined && status !== '') {
    where += ' AND o.status = ?';
    params.push(status);
  }
  const list = db.prepare(`
    SELECT o.*, b.name as box_name, b.cover_image
    FROM blind_box_order o LEFT JOIN blind_box b ON o.box_id = b.id
    ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const count = db.prepare(`SELECT COUNT(*) c FROM blind_box_order o ${where}`).get(...params).c;
  res.json(success({ list, count, page: +page, limit: +limit }));
});

module.exports = router;
