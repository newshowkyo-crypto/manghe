/**
 * 后台管理路由
 *
 * 批次 A：R2-P0-01 修复
 * - 登录使用独立速率限制
 * - 菜单需要管理员鉴权
 * - 敏感字段过滤
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDB } = require('../lib/db');
const { adminAuth, filterSensitiveFields } = require('../middleware/admin-auth');
// N49：共用限流器不再挂后台登录（连续失败锁定覆盖该防护；不改 lib/security 本身）

const router = express.Router();
function resourcePermission(resource,action){
  return (req,res,next)=>{
    req.params.table=resource;
    const security=require('../middleware/admin-auth');
    return security.requirePermission(action)(req,res,()=>security.audit(action)(req,res,next));
  };
}
const JWT_SECRET = require('../lib/secret').resolveJwtSecret();

// N49（G-82）：后台登录连续失败锁定——按用户名计数（不论账号是否存在），连续失败 5 次锁 15 分钟。
// 内存计数（无迁移）；时钟可注入（N49_ADMIN_LOCK_NOW 覆盖测试）。判断在共用限流器之前，只挂后台登录这一处。
const ADMIN_LOCK_MAX_FAILS = 5;
const ADMIN_LOCK_WINDOW_MS = 15 * 60 * 1000;
const adminLockFails = new Map(); // username(小写) -> { count, until }（until 非空=锁定中）
function adminLockNow() {
  if (process.env.N49_ADMIN_LOCK_NOW) return Number(process.env.N49_ADMIN_LOCK_NOW);
  return Date.now();
}
function adminLockCheck(username) {
  const key = String(username || '').toLowerCase();
  const rec = adminLockFails.get(key);
  if (!rec) return { locked: false };
  if (rec.until != null) {
    if (adminLockNow() < rec.until) return { locked: true, retry_after_s: Math.ceil((rec.until - adminLockNow()) / 1000) };
    adminLockFails.delete(key); // 锁定期满恢复
  }
  return { locked: false };
}
function adminLockRecordFail(username) {
  const key = String(username || '').toLowerCase();
  const rec = adminLockFails.get(key) || { count: 0, until: null };
  rec.count += 1;
  if (rec.count >= ADMIN_LOCK_MAX_FAILS) { rec.until = adminLockNow() + ADMIN_LOCK_WINDOW_MS; rec.count = 0; }
  adminLockFails.set(key, rec);
}
function adminLockReset(username) { adminLockFails.delete(String(username || '').toLowerCase()); }
function auditLogin(req, action) {
  try {
    const db = getDB();
    const uname = String((req.body || {}).username || '');
    // M32：统一出口（logEvent——脱敏/request_id/截断）
    require('../lib/audit').logEvent(db, { req, admin: { id: null, username: uname }, action, resource: 'admin_login', resourceId: null, details: { username: uname } });
  } catch { /* 审计失败不阻断登录 */ }
}

// 后台登录
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.json({ code: 400, msg: 'Usuario y contraseña son obligatorios.' });
  }

  // N49（G-82）：连续失败锁定先于限流器——期间口令正确也拒绝
  const lock = adminLockCheck(username);
  if (lock.locked) {
    auditLogin(req, 'login_locked');
    return res.status(429).json({ code: 429, msg: 'ERR_ADMIN_LOCKED: Cuenta bloqueada temporalmente por intentos fallidos. Intenta de nuevo en ' + lock.retry_after_s + ' segundos.' });
  }

  const db = getDB();
  const admin = db.prepare('SELECT * FROM admin WHERE username = ?').get(username);

  if (!admin || admin.status !== 1) {
    adminLockRecordFail(username);
    auditLogin(req, 'login_failed');
    return res.json({ code: 400, msg: 'El administrador no existe o está desactivado.' });
  }

  if (!bcrypt.compareSync(password, admin.password)) {
    adminLockRecordFail(username);
    auditLogin(req, 'login_failed');
    return res.json({ code: 400, msg: 'Contraseña incorrecta.' });
  }

  adminLockReset(username);
  auditLogin(req, 'login_success');

  // 更新登录时间
  db.prepare(`UPDATE admin SET last_login = datetime('now') WHERE id = ?`).run(admin.id);

  // R6-P1-06: 从 auth_group 动态获取角色（不再硬编码 group_id）
  const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(admin.group_id);
  let role = 'viewer';
  if (group) {
    // 根据 rules 判断角色：通配符为 superadmin，包含大量表权限为 admin，只读为 editor/viewer
    try {
      const rules = JSON.parse(group.rules || '[]');
      if (rules.includes('*')) {
        role = 'superadmin';
      } else if (rules.some(r => r.includes('.*') || r.includes('.delete') || r.includes('.batchDelete'))) {
        role = 'admin';
      } else if (rules.some(r => r.includes('.list') || r.includes('.detail') || r.includes('.create') || r.includes('.update'))) {
        role = 'editor';
      }
    } catch (e) {
      console.error('Failed to parse group rules:', e.message);
    }
  }

  // R6-P1-06: JWT 中包含 group_id，用于实时校验角色变更
  const token = jwt.sign(
    { id: admin.id, username: admin.username, role, group_id: admin.group_id,auth_state:require('../lib/session-state').fingerprint('admin',admin,JWT_SECRET) },
    JWT_SECRET,
    { expiresIn: '12h' } // N49（G-82）：管理员令牌有效期 ≤ 12 小时，过期重新登录
  );

  const safeAdmin = filterSensitiveFields(admin);

  res.json({ code: 200, msg: 'Inicio de sesión exitoso.', data: { token, admin: safeAdmin } });
});

// Lightweight permission view for the admin shell. It contains resource/action
// names only, never configuration values or secrets. The backend remains the
// final authorization boundary for every route.
router.get('/me/permissions', adminAuth, (req, res) => {
  const p = req.adminPermissions || {};
  const resources = {};
  for (const [resource, actions] of Object.entries(p.resources || {})) resources[resource] = [...actions];
  return res.json({ code: 200, msg: 'success', data: { all: !!(p.allResources && p.allActions), resources } });
});

// 后台统计（需要管理员鉴权）
// N50（G-08/G-77/G-80）：首页看板改为本站口径——当日按墨西哥城日界（UTC-6），金额从钱包流水按来源汇总（按会员币种分列，不相加）。
function mxDayStartUtc() {
  const mxNow = new Date(Date.now() - 6 * 3600 * 1000);
  return mxNow.toISOString().slice(0, 10) + ' 06:00:00';
}
function ledgerTotalsByCurrency(db, source, sinceExpr, args) {
  const rows = db.prepare(`
    SELECT m.currency_code AS currency,
      SUM(CASE WHEN l.direction = 'credit' THEN l.amount_cents ELSE -l.amount_cents END) AS total
    FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
    WHERE l.source = ? ${sinceExpr}
    GROUP BY m.currency_code`).all(source, ...args);
  const out = {};
  for (const r of rows) out[r.currency || 'MXN'] = r.total || 0;
  return out;
}
router.get('/dashboard/stats', adminAuth, resourcePermission('dashboard','list'), (req, res) => {
  const db = getDB();
  try {
    const dayStart = mxDayStartUtc();
    const opensToday = db.prepare('SELECT COUNT(*) c FROM fair_open_record WHERE created_at >= ?').get(dayStart).c;
    const memberCount = db.prepare('SELECT COUNT(*) c FROM member').get().c;
    const boxOnSale = db.prepare('SELECT COUNT(*) c FROM blind_box WHERE status = 1').get().c;
    const totalOpens = db.prepare('SELECT COUNT(*) c FROM fair_open_record').get().c;
    const totalPrizes = db.prepare('SELECT COUNT(*) c FROM prize_record').get().c;
    const depositTotal = ledgerTotalsByCurrency(db, 'deposit', '', []);
    const recycleTotal = ledgerTotalsByCurrency(db, 'recycle', '', []);
    const cashoutTotal = ledgerTotalsByCurrency(db, 'cashout', '', []);
    // 手续费：流水里本金与手续费是同一笔扣账拆不开——从已打款出金单取（fee 列），联会员币种
    const feeRows = db.prepare(`
      SELECT m.currency_code AS currency, SUM(c.fee) AS total
      FROM cashout c LEFT JOIN member m ON m.id = c.member_id
      WHERE c.status = 'paid' GROUP BY m.currency_code`).all();
    const feeTotal = {};
    for (const r of feeRows) feeTotal[r.currency || 'MXN'] = r.total || 0;
    res.json({
      code: 200,
      data: {
        today_opens: opensToday,
        today_deposit_by_currency: ledgerTotalsByCurrency(db, 'deposit', 'AND l.created_at >= ?', [dayStart]),
        member_count: memberCount,
        box_on_sale: boxOnSale,
        total_opens: totalOpens,
        total_prizes: totalPrizes,
        deposit_total_by_currency: depositTotal,
        recycle_total_by_currency: recycleTotal,
        cashout_total_by_currency: cashoutTotal,
        fee_total_by_currency: feeTotal,
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 平台出赏总览（N50 / G-77/G-80：本站口径——开盒/奖品计数 + 流水金额按来源，金额不带 ¥）
router.get('/statistics/overall', adminAuth, resourcePermission('statistics_overall','list'), (req, res) => {
  const db = getDB();
  try {
    const dayStart = new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10) + ' 06:00:00';
    const fmt = (m) => Object.entries(m || {}).map(([c, v]) => c + ' ' + (Number(v) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })).join(' · ') || '—';
    const totals = (source, todayOnly) => {
      const sinceSql = todayOnly ? 'AND l.created_at >= ?' : '';
      const rows = db.prepare(`
        SELECT COALESCE(m.currency_code, 'MXN') AS currency,
          SUM(CASE WHEN l.direction = 'credit' THEN l.amount_cents ELSE -l.amount_cents END) AS total
        FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
        WHERE l.source = ? ${sinceSql}
        GROUP BY m.currency_code`).all(source, ...(todayOnly ? [dayStart] : []));
      const m = {};
      for (const r of rows) m[r.currency] = r.total || 0;
      return m;
    };
    const opensToday = db.prepare('SELECT COUNT(*) c FROM fair_open_record WHERE created_at >= ?').get(dayStart).c;
    const prizesToday = db.prepare('SELECT COUNT(*) c FROM prize_record WHERE created_at >= ?').get(dayStart).c;
    const allOpens = db.prepare('SELECT COUNT(*) c FROM fair_open_record').get().c;
    const allPrizes = db.prepare('SELECT COUNT(*) c FROM prize_record').get().c;
    res.json({
      code: 0,
      data: {
        stats: [
          { label: 'Aperturas de hoy', value: opensToday },
          { label: 'Premios de hoy', value: prizesToday },
          { label: 'Recargas de hoy', value: fmt(totals('deposit', true)) },
          { label: 'Aperturas totales', value: allOpens },
          { label: 'Premios totales', value: allPrizes },
          { label: 'Reciclajes acumulados', value: fmt(totals('recycle', false)) },
        ],
        list: [],
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 用户金额汇总（N50：本站口径——两池余额与流水汇总，不再读旧表）
router.get('/statistics/user_game_summary', adminAuth, resourcePermission('statistics_user_game_summary','list'), (req, res) => {
  const db = getDB();
  try {
    const userCount = db.prepare('SELECT COUNT(*) c FROM member').get().c;
    const fmt = (m) => Object.entries(m || {}).map(([c, v]) => c + ' ' + (Number(v) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })).join(' · ') || '—';
    const totals = (source) => {
      const rows = db.prepare(`
        SELECT COALESCE(m.currency_code, 'MXN') AS currency,
          SUM(CASE WHEN l.direction = 'credit' THEN l.amount_cents ELSE -l.amount_cents END) AS total
        FROM mx_wallet_ledger l LEFT JOIN member m ON m.id = l.member_id
        WHERE l.source = ? GROUP BY m.currency_code`).all(source);
      const m = {};
      for (const r of rows) m[r.currency] = r.total || 0;
      return m;
    };
    const list = db.prepare(`
      SELECT m.id as user_id, m.nickname, m.balance_mx, m.prize_cash, m.currency_code,
        (SELECT COALESCE(SUM(CASE WHEN l.direction='credit' THEN l.amount_cents ELSE -l.amount_cents END),0)
          FROM mx_wallet_ledger l WHERE l.member_id = m.id AND l.source = 'deposit') as total_recharge,
        (SELECT COUNT(*) FROM fair_open_record f WHERE f.member_id = m.id) as total_draw,
        (SELECT COUNT(*) FROM prize_record p WHERE p.member_id = m.id) as total_prize
      FROM member m ORDER BY m.id LIMIT 50
    `).all();
    res.json({
      code: 0,
      data: {
        stats: [
          { label: 'Total de usuarios', value: userCount },
          { label: 'Recargas acumuladas', value: fmt(totals('deposit')) },
          { label: 'Aperturas acumuladas', value: db.prepare('SELECT COUNT(*) c FROM fair_open_record').get().c },
          { label: 'Premios entregados', value: db.prepare('SELECT COUNT(*) c FROM prize_record').get().c },
        ],
        list,
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 标签看板
router.get('/member_tag/dashboard', adminAuth, resourcePermission('member_tag','list'), (req, res) => {
  const db = getDB();
  try {
    const tagCount = db.prepare('SELECT COUNT(*) c FROM member_tag').get().c;
    const markedCount = db.prepare('SELECT COUNT(*) c FROM member_tag_rel').get().c;
    const list = db.prepare(`
      SELECT t.name, t.color,
        (SELECT COUNT(*) FROM member_tag_rel r WHERE r.tag_id = t.id) as count
      FROM member_tag t ORDER BY t.id
    `).all();
    res.json({
      code: 0,
      data: {
        stats: [
          { label: 'Total de etiquetas', value: tagCount },
          { label: 'Usuarios etiquetados', value: markedCount },
          { label: 'Socios nuevos de hoy', value: db.prepare("SELECT COUNT(*) c FROM member WHERE created_at >= ?").get(new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10) + ' 06:00:00').c }, // N50：真实数（城日界），不再写死 0
        ],
        list,
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 风控数据大屏
router.get('/RiskAlert/dashboard', adminAuth, resourcePermission('risk_alert','list'), (req, res) => {
  const db = getDB();
  try {
    const today = new Date().toISOString().slice(0, 10);
    const todayBlocked = db.prepare(`SELECT COUNT(*) c FROM security_protect_log WHERE date(created_at) = date(?)`).get(today).c;
    const pendingAlerts = db.prepare(`SELECT COUNT(*) c FROM risk_alert WHERE is_read = 0`).get().c;
    const highRiskUsers = db.prepare(`SELECT COUNT(DISTINCT member_id) c FROM risk_alert WHERE level = 3 AND is_read = 0`).get().c;
    const paymentRisk = db.prepare(`SELECT COUNT(*) c FROM payment_risk_log WHERE date(created_at) = date(?)`).get(today).c;
    const alerts = db.prepare(`SELECT type, level, content, created_at FROM risk_alert ORDER BY id DESC LIMIT 20`).all();
    res.json({
      code: 0,
      data: {
        stats: [
          { label: 'Bloqueos de hoy', value: todayBlocked },
          { label: 'Alertas pendientes', value: pendingAlerts },
          { label: 'Usuarios de alto riesgo', value: highRiskUsers },
          { label: 'Riesgo de pago', value: paymentRisk },
        ],
        list: alerts.map(a => ({ level: a.level, name: a.type, type: a.type, description: a.content, created_at: a.created_at })),
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 后台菜单（需要管理员鉴权）
router.get('/menu', adminAuth, (req, res) => {
  // 根据角色返回不同菜单
  const role = req.adminRole;
  const allMenu = [
    { name: 'Inicio', icon: 'layui-icon-home', url: '/admin/index/home' },
    { name: 'Configuración', icon: 'layui-icon-set', url: 'javascript:;', subMenus: [
      { name: 'Parámetros generales', url: '/admin/general/website' },
      { name: 'Configuración internacional', url: '/admin/general/overseas' },
      { name: 'Instantáneas de probabilidades', url: '/admin/compliance/probability_version' },
    ]},
    { name: 'Cajas misteriosas', icon: 'layui-icon-gift', url: 'javascript:;', subMenus: [
      { name: 'Lista de cajas', url: '/admin/blind_box/index' },
      { name: 'Premios de cajas', url: '/admin/blind_box_goods/index' },
      { name: 'Grupos de probabilidad', url: '/admin/odds_group/index' },
      { name: 'Elementos de probabilidad', url: '/admin/odds_item/index' },
    ]},
    { name: 'Usuarios', icon: 'layui-icon-user', url: 'javascript:;', subMenus: [
      { name: 'Lista de usuarios', url: '/admin/member/index' },
    ]},
    { name: 'Pedidos', icon: 'layui-icon-list', url: 'javascript:;', subMenus: [
      { name: 'Pedidos de cajas', url: '/admin/blind_box_order/index' },
      { name: 'Pedidos de productos', url: '/admin/goods_order/index' },
      { name: 'Historial de premios', url: '/admin/prize_record/index' },
    ]},
    { name: 'Finanzas', icon: 'layui-icon-dollar', url: 'javascript:;', subMenus: [
      { name: 'Bitácora de movimientos', url: '/admin/money_log/index' },
      { name: 'Recargas', url: '/admin/recharge_order/index' },
    ]},
    { name: 'Tienda', icon: 'layui-icon-cart', url: 'javascript:;', subMenus: [
      { name: 'Lista de productos', url: '/admin/goods/index' },
      { name: 'Categorías', url: '/admin/goods_category/index' },
    ]},
    { name: 'Marketing', icon: 'layui-icon-tag', url: 'javascript:;', subMenus: [
      { name: 'Plantillas de cupones', url: '/admin/coupon_template/index' },
      { name: 'Cupones de usuarios', url: '/admin/member_coupon/index' },
    ]},
    { name: 'Sistema', icon: 'layui-icon-set-sm', url: 'javascript:;', subMenus: [
      { name: 'Administradores', url: '/admin/admin/index' },
      { name: 'Grupos de permisos', url: '/admin/auth_group/index' },
      { name: 'Bitácora de operaciones', url: '/admin/admin_audit_log/index' },
    ]},
  ];

  // 根据角色过滤菜单
  let menu = allMenu;
  if (role === 'editor') {
    menu = allMenu.filter(m => ['Inicio', 'Cajas misteriosas', 'Configuración', 'Tienda'].includes(m.name));
  } else if (role === 'viewer') {
    menu = allMenu.filter(m => ['Inicio', 'Cajas misteriosas', 'Usuarios', 'Pedidos'].includes(m.name));
  }

  res.json({ code: 200, data: menu });
});

// ==================== 投诉与售后 ====================

// 投诉列表（支持筛选、分页、排序）
router.get('/complaint/list', adminAuth, resourcePermission('complaint','list'), (req, res) => {
  const db = getDB();
  try {
    const { page = 1, limit = 20, status, type, keyword } = req.query;
    const offset = (page - 1) * limit;
    const where = [];
    const params = [];
    if (status !== undefined && status !== '') {
      where.push('c.status = ?');
      params.push(status);
    }
    if (type) {
      where.push('c.type = ?');
      params.push(type);
    }
    if (keyword) {
      where.push('(c.order_no LIKE ? OR c.member_id = ?)');
      params.push(`%${keyword}%`, keyword);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const list = db.prepare(`
      SELECT c.*, m.nickname as member_nickname, m.mobile as member_mobile
      FROM complaint c LEFT JOIN member m ON m.id = c.member_id
      ${whereSql} ORDER BY c.id DESC LIMIT ? OFFSET ?
    `).all(...params, limit, offset);
    const count = db.prepare(`SELECT COUNT(*) c FROM complaint c ${whereSql}`).get(...params).c;
    res.json({ code: 0, msg: '', count, data: list });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 投诉处理（更新状态+回复）
router.post('/complaint/process', adminAuth, resourcePermission('complaint','update'), (req, res) => {
  const db = getDB();
  try {
    const { id, status, reply, compensation } = req.body;
    if (!id) return res.json({ code: 400, msg: 'Falta el ID de la queja.' });
    // LOOP-K N02（G-22）：带补偿金额的请求整单拒绝（旧调账写冻结字段已关停），不更新投诉
    if (compensation && Number(compensation) > 0) {
      return res.json({ code: 410, msg: 'ERR_FEATURE_RETIRED: Esta función ya no está disponible', data: null });
    }
    const complaint = db.prepare('SELECT * FROM complaint WHERE id = ?').get(id);
    if (!complaint) return res.json({ code: 404, msg: 'La queja no existe.' });
    if (![1, 2, 3].includes(status)) {
      return res.json({ code: 400, msg: 'Estado de procesamiento no válido.' });
    }
    db.prepare('UPDATE complaint SET status = ?, reply = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(status, reply || '', id);
    // 记录处理消息
    if (reply) {
      db.prepare('INSERT INTO complaint_message (complaint_id, member_id, content, created_at) VALUES (?, ?, ?, datetime(\'now\'))')
        .run(id, 0, `[Respuesta del soporte] ${reply}`);
    }
    // 补偿分支已删除（LOOP-K N02 / G-22）：运营补发唯一入口是 /admin/wallet_grant（N05）
    res.json({ code: 200, msg: 'Procesado correctamente.', data: { id } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 投诉配置（读取/更新 complaint_reason）
router.get('/complaint/config', adminAuth, resourcePermission('complaint_reason','list'), (req, res) => {
  const db = getDB();
  try {
    const reasons = db.prepare('SELECT * FROM complaint_reason ORDER BY sort DESC').all();
    res.json({ code: 200, msg: 'success', data: reasons });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

router.post('/complaint/config', adminAuth, resourcePermission('complaint_reason','update'), (req, res) => {
  const db = getDB();
  try {
    const { reasons } = req.body;
    if (!Array.isArray(reasons)) return res.json({ code: 400, msg: 'Datos de configuración no válidos.' });
    const update = db.prepare('UPDATE complaint_reason SET reason_text = ?, reason_text_en = ?, reason_text_es = ?, status = ? WHERE id = ?');
    for (const r of reasons) {
      if (r.id) {
        update.run(r.reason_text || '', r.reason_text_en || '', r.reason_text_es || '', r.status ?? 1, r.id);
      }
    }
    res.json({ code: 200, msg: 'Configuración guardada.', data: null });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// ==================== 数据清理 ====================

// 数据清理列表（统计各表可清理数量）
router.get('/data_clean/list', adminAuth, resourcePermission('data_clean','list'), (req, res) => {
  const db = getDB();
  try {
    const items = [
      { key: 'login_log', name: 'Bitácora de accesos', desc: 'Elimina accesos con más de 30 días', count: db.prepare('SELECT COUNT(*) c FROM admin_log WHERE created_at < datetime(\'now\', \'-30 days\')').get().c },
      { key: 'operation_log', name: 'Bitácora de operaciones', desc: 'Elimina operaciones con más de 90 días', count: db.prepare('SELECT COUNT(*) c FROM admin_audit_log WHERE created_at < datetime(\'now\', \'-90 days\')').get().c },
      { key: 'draw_audit', name: 'Auditoría de tiradas', desc: 'Elimina tiradas con más de 180 días', count: db.prepare('SELECT COUNT(*) c FROM draw_audit WHERE created_at < datetime(\'now\', \'-180 days\')').get().c },
      { key: 'money_log', name: 'Bitácora de movimientos', desc: 'Elimina movimientos liquidados hace más de 1 año', count: db.prepare('SELECT COUNT(*) c FROM money_log WHERE created_at < datetime(\'now\', \'-1 year\')').get().c },
      { key: 'risk_alert', name: 'Alertas de riesgo', desc: 'Elimina alertas leídas con más de 30 días', count: db.prepare('SELECT COUNT(*) c FROM risk_alert WHERE is_read = 1 AND created_at < datetime(\'now\', \'-30 days\')').get().c },
      { key: 'security_protect_log', name: 'Bitácora de seguridad', desc: 'Elimina bloqueos con más de 90 días', count: db.prepare('SELECT COUNT(*) c FROM security_protect_log WHERE created_at < datetime(\'now\', \'-90 days\')').get().c },
    ];
    const logs = db.prepare('SELECT * FROM admin_audit_log WHERE action = \'data_clean\' ORDER BY id DESC LIMIT 20').all();
    res.json({ code: 200, msg: 'success', data: { items, logs } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 执行数据清理
router.post('/data_clean/execute', adminAuth, resourcePermission('data_clean','update'), (req, res) => {
  const db = getDB();
  try {
    const { key } = req.body;
    if (!key) return res.json({ code: 400, msg: 'Falta el tipo de limpieza.' });
    let deleted = 0;
    switch (key) {
      case 'login_log':
        deleted = db.prepare('DELETE FROM admin_log WHERE created_at < datetime(\'now\', \'-30 days\')').run().changes;
        break;
      case 'operation_log':
        deleted = db.prepare('DELETE FROM admin_audit_log WHERE created_at < datetime(\'now\', \'-90 days\')').run().changes;
        break;
      case 'draw_audit':
        deleted = db.prepare('DELETE FROM draw_audit WHERE created_at < datetime(\'now\', \'-180 days\')').run().changes;
        break;
      case 'money_log':
        deleted = db.prepare('DELETE FROM money_log WHERE created_at < datetime(\'now\', \'-1 year\')').run().changes;
        break;
      case 'risk_alert':
        deleted = db.prepare('DELETE FROM risk_alert WHERE is_read = 1 AND created_at < datetime(\'now\', \'-30 days\')').run().changes;
        break;
      case 'security_protect_log':
        deleted = db.prepare('DELETE FROM security_protect_log WHERE created_at < datetime(\'now\', \'-90 days\')').run().changes;
        break;
      default:
        return res.json({ code: 400, msg: 'Tipo de limpieza no válido.' });
    }
    // 记录审计
    // M32：统一出口
    require('../lib/audit').logEvent(db, { req, admin: req.admin, action: 'data_clean', resource: key, resourceId: null, details: { deleted } });
    res.json({ code: 200, msg: `Limpieza completa: ${deleted} registros eliminados`, data: { key, deleted } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// ==================== 权限管理 ====================

// 获取角色权限
router.get('/auth/permissions/:id', adminAuth, resourcePermission('auth_group','detail'), (req, res) => {
  const db = getDB();
  try {
    const groupId = req.params.id;
    const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(groupId);
    if (!group) return res.json({ code: 404, msg: 'El rol no existe.' });
    let permissions = [];
    try {
      permissions = JSON.parse(group.rules || '[]');
    } catch (e) {
      permissions = [];
    }
    res.json({ code: 0, msg: 'success', data: permissions });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 保存角色权限
router.post('/auth/permissions', adminAuth, resourcePermission('auth_group','update'), (req, res) => {
  const db = getDB();
  try {
    // L48（G-83）：角色规则改动仅超管（按库实况推导 rank——不信任 JWT role）
    const actorGroup = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(req.admin.group_id);
    if (require('../middleware/admin-auth').groupRank(actorGroup && actorGroup.rules) !== 3) {
      return res.json({ code: 403, msg: 'ERR_ROLE_HIERARCHY: solo un superadministrador edita roles.', data: null });
    }
    const { role_id, permissions } = req.body;
    if (!role_id) return res.json({ code: 400, msg: 'Falta el ID del rol.' });
    if (!Array.isArray(permissions)) return res.json({ code: 400, msg: 'Formato de permisos no válido.' });
    const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(role_id);
    if (!group) return res.json({ code: 404, msg: 'El rol no existe.' });
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = ?').run(JSON.stringify(permissions), role_id);
    res.json({ code: 200, msg: 'Permisos guardados.', data: { role_id, count: permissions.length } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// ==================== 配置管理（网站/海外/安全） ====================

// 通用配置读取
function getConfig(db, tableName) {
  const rows = db.prepare(`SELECT * FROM ${tableName} ORDER BY id`).all();
  const config = {};
  for (const row of rows) {
    if (row.key !== undefined) config[row.key] = row.value;
    else if (row.name !== undefined) config[row.name] = row.value;
  }
  return config;
}

// 获取配置
router.get('/config/website', adminAuth, resourcePermission('config_website','list'), (req, res) => {
  const db = getDB();
  try {
    const config = getConfig(db, 'config_website');
    res.json({ code: 200, msg: 'success', data: config });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

router.get('/config/overseas', adminAuth, resourcePermission('config_overseas','list'), (req, res) => {
  const db = getDB();
  try {
    const config = getConfig(db, 'config_overseas');
    res.json({ code: 200, msg: 'success', data: config });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

router.get('/config/security_protect', adminAuth, resourcePermission('security_protect_settings','list'), (req, res) => {
  const db = getDB();
  try {
    const config = getConfig(db, 'security_protect_settings');
    res.json({ code: 200, msg: 'success', data: config });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 保存配置
router.post('/config/website', adminAuth, resourcePermission('config_website','update'), (req, res) => {
  const db = getDB();
  try {
    const config = req.body || {};
    const upsert = db.prepare(`INSERT OR REPLACE INTO config_website (key, value, group_name, label) VALUES (?, ?, 'system', ?)`);
    for (const [key, value] of Object.entries(config)) {
      upsert.run(key, String(value), key);
    }
    res.json({ code: 200, msg: 'Guardado correctamente.', data: { count: Object.keys(config).length } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

router.post('/config/overseas', adminAuth, resourcePermission('config_overseas','update'), (req, res) => {
  const db = getDB();
  try {
    const config = req.body || {};
    const upsert = db.prepare(`INSERT OR REPLACE INTO config_overseas (key, value, group_name, label) VALUES (?, ?, 'system', ?)`);
    for (const [key, value] of Object.entries(config)) {
      upsert.run(key, String(value), key);
    }
    res.json({ code: 200, msg: 'Guardado correctamente.', data: { count: Object.keys(config).length } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

router.post('/config/security_protect', adminAuth, resourcePermission('security_protect_settings','update'), (req, res) => {
  const db = getDB();
  try {
    const config = req.body || {};
    const upsert = db.prepare(`INSERT OR REPLACE INTO security_protect_settings (key, value) VALUES (?, ?)`);
    for (const [key, value] of Object.entries(config)) {
      upsert.run(key, String(value));
    }
    res.json({ code: 200, msg: 'Guardado correctamente.', data: { count: Object.keys(config).length } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 获取权限列表
router.get('/auth/permissions', adminAuth, resourcePermission('auth_group','list'), (req, res) => {
  const db = getDB();
  try {
    const groups = db.prepare('SELECT id, name, rules FROM auth_group ORDER BY id').all();
    res.json({ code: 200, msg: 'success', data: groups });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// N49（G-82）：权限目录下发——权限管理页与后端共用的唯一清单（PERMISSION_CATALOG）
router.get('/auth/catalog', adminAuth, resourcePermission('auth_group','list'), (req, res) => {
  const { PERMISSION_CATALOG } = require('../middleware/admin-auth');
  return res.json({ code: 200, msg: 'success', data: { catalog: PERMISSION_CATALOG } });
});

// ==================== N49（G-26/G-82）：管理员改密专用接口 ====================
// 当前管理员凭旧口令改自己的口令；通用增删改的 admin.password 已出白名单（admin-crud.js）。
// 成功：写审计、session_version+1（现有会话全部失效）、返回新令牌。
router.post('/password/change', adminAuth, (req, res) => {
  const db = getDB();
  const { old_password, new_password } = req.body || {};
  if (!old_password || !new_password) return res.json({ code: 400, msg: 'La contraseña actual y la nueva son obligatorias.', data: null });
  if (typeof new_password !== 'string' || new_password.length < 8) return res.json({ code: 422, msg: 'ERR_BAD_PASSWORD: la nueva contraseña debe tener al menos 8 caracteres', data: null });
  const row = db.prepare('SELECT * FROM admin WHERE id = ?').get(req.admin.id);
  if (!row || !bcrypt.compareSync(old_password, row.password)) {
    return res.json({ code: 422, msg: 'ERR_OLD_PASSWORD: la contraseña actual no es correcta', data: null });
  }
  if (bcrypt.compareSync(new_password, row.password)) {
    return res.json({ code: 422, msg: 'ERR_SAME_PASSWORD: la nueva contraseña debe ser distinta de la actual', data: null });
  }
  const hash = bcrypt.hashSync(new_password, 10);
  const tx = db.transaction(() => {
    db.prepare('UPDATE admin SET password = ?, session_version = session_version + 1 WHERE id = ?').run(hash, req.admin.id);
    // L52（G-87）：统一审计出口——request_id 透传、口令类键自动脱敏（不落任何明文/哈希）
    require('../lib/audit').logEvent(db, {
      req, admin: req.admin, action: 'password_change', resource: 'admin', resourceId: String(req.admin.id),
      details: { via: 'password/change' },
    });
  });
  tx();
  const fresh = db.prepare('SELECT * FROM admin WHERE id = ?').get(req.admin.id);
  const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(fresh.group_id);
  let role = 'viewer';
  try {
    const rules = JSON.parse(group?.rules || '[]');
    if (rules.includes('*')) role = 'superadmin';
  } catch { /* keep viewer */ }
  const token = jwt.sign(
    { id: fresh.id, username: fresh.username, role, group_id: fresh.group_id, auth_state: require('../lib/session-state').fingerprint('admin', fresh, JWT_SECRET) },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
  return res.json({ code: 200, msg: 'Contraseña actualizada. Inicia sesión de nuevo con la nueva contraseña.', data: { token } });
});

module.exports = router;
