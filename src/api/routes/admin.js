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
const { createLoginRateLimiter } = require('../lib/security');

const router = express.Router();
function resourcePermission(resource,action){
  return (req,res,next)=>{
    req.params.table=resource;
    const security=require('../middleware/admin-auth');
    return security.requirePermission(action)(req,res,()=>security.audit(action)(req,res,next));
  };
}
const JWT_SECRET = require('../lib/secret').resolveJwtSecret();

// 登录速率限制：15分钟内最多5次尝试
const loginLimiter = createLoginRateLimiter(900000, 5);

// 后台登录
router.post('/login', loginLimiter, (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.json({ code: 400, msg: '用户名和密码不能为空' });
  }

  const db = getDB();
  const admin = db.prepare('SELECT * FROM admin WHERE username = ?').get(username);

  if (!admin || admin.status !== 1) {
    return res.json({ code: 400, msg: '管理员不存在或已禁用' });
  }

  if (!bcrypt.compareSync(password, admin.password)) {
    return res.json({ code: 400, msg: '密码错误' });
  }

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
    { expiresIn: '24h' }
  );

  const safeAdmin = filterSensitiveFields(admin);

  res.json({ code: 200, msg: '登录成功', data: { token, admin: safeAdmin } });
});

// 后台统计（需要管理员鉴权）
router.get('/dashboard/stats', adminAuth, resourcePermission('dashboard','list'), (req, res) => {
  const db = getDB();
  try {
    const today = new Date().toISOString().slice(0, 10);
    const orderCount = db.prepare(`
      SELECT COUNT(*) c FROM blind_box_order WHERE date(created_at) = date(?)
    `).get(today).c;
    const incomeResult = db.prepare(`
      SELECT COALESCE(SUM(total_price), 0) total FROM blind_box_order
      WHERE status >= 1 AND date(created_at) = date(?)
    `).get(today);
    const income = incomeResult.total;
    const userCount = db.prepare('SELECT COUNT(*) c FROM member').get().c;
    const boxCount = db.prepare('SELECT COUNT(*) c FROM blind_box WHERE status = 1').get().c;
    const totalOrders = db.prepare('SELECT COUNT(*) c FROM blind_box_order').get().c;
    const totalPrize = db.prepare('SELECT COUNT(*) c FROM prize_record').get().c;
    res.json({
      code: 200,
      data: {
        todayOrders: orderCount,
        todayIncome: income,
        userCount,
        boxCount,
        totalOrders,
        totalPrize,
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 平台出赏总览
router.get('/statistics/overall', adminAuth, resourcePermission('statistics_overall','list'), (req, res) => {
  const db = getDB();
  try {
    const today = new Date().toISOString().slice(0, 10);
    const orderCount = db.prepare(`SELECT COUNT(*) c FROM blind_box_order WHERE date(created_at) = date(?)`).get(today).c;
    const totalAmount = db.prepare(`SELECT COALESCE(SUM(total_price),0) t FROM blind_box_order WHERE status >= 1 AND date(created_at) = date(?)`).get(today).t;
    const prizeAmount = db.prepare(`SELECT COALESCE(SUM(prize_value),0) t FROM prize_record WHERE date(created_at) = date(?)`).get(today).t;
    const allOrders = db.prepare('SELECT COUNT(*) c FROM blind_box_order').get().c;
    const allAmount = db.prepare('SELECT COALESCE(SUM(total_price),0) t FROM blind_box_order WHERE status >= 1').get().t;
    const allPrize = db.prepare('SELECT COALESCE(SUM(prize_value),0) t FROM prize_record').get().t;
    res.json({
      code: 0,
      data: {
        stats: [
          { label: '今日订单', value: orderCount },
          { label: '今日出赏', value: '¥' + (prizeAmount / 100).toFixed(2) },
          { label: '今日利润', value: '¥' + ((totalAmount - prizeAmount) / 100).toFixed(2) },
          { label: '累计订单', value: allOrders },
          { label: '累计出赏', value: '¥' + (allPrize / 100).toFixed(2) },
          { label: '累计利润', value: '¥' + ((allAmount - allPrize) / 100).toFixed(2) },
        ],
        list: [],
      },
    });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 用户金额汇总
router.get('/statistics/user_game_summary', adminAuth, resourcePermission('statistics_user_game_summary','list'), (req, res) => {
  const db = getDB();
  try {
    const userCount = db.prepare('SELECT COUNT(*) c FROM member').get().c;
    const totalRecharge = db.prepare(`SELECT COALESCE(SUM(amount),0) t FROM recharge_order WHERE pay_status = 1`).get().t;
    const totalDraw = db.prepare(`SELECT COALESCE(SUM(total_price),0) t FROM blind_box_order WHERE status >= 1`).get().t;
    const totalPrize = db.prepare('SELECT COALESCE(SUM(prize_value),0) t FROM prize_record').get().t;
    const list = db.prepare(`
      SELECT m.id as user_id, m.nickname, m.balance,
        COALESCE((SELECT SUM(amount) FROM recharge_order r WHERE r.member_id = m.id AND r.pay_status = 1), 0) as total_recharge,
        COALESCE((SELECT SUM(total_price) FROM blind_box_order o WHERE o.member_id = m.id AND o.status >= 1), 0) as total_draw,
        COALESCE((SELECT SUM(prize_value) FROM prize_record p WHERE p.member_id = m.id), 0) as total_prize
      FROM member m ORDER BY m.id LIMIT 50
    `).all();
    res.json({
      code: 0,
      data: {
        stats: [
          { label: '总用户', value: userCount },
          { label: '总充值', value: '¥' + (totalRecharge / 100).toFixed(2) },
          { label: '总抽奖', value: '¥' + (totalDraw / 100).toFixed(2) },
          { label: '总中奖', value: '¥' + (totalPrize / 100).toFixed(2) },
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
          { label: '总标签数', value: tagCount },
          { label: '已标记用户', value: markedCount },
          { label: '今日新增', value: 0 },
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
          { label: '今日拦截', value: todayBlocked },
          { label: '待处理预警', value: pendingAlerts },
          { label: '高风险用户', value: highRiskUsers },
          { label: '支付风险', value: paymentRisk },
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
    { name: '管理首页', icon: 'layui-icon-home', url: '/admin/index/home' },
    { name: '系统设置', icon: 'layui-icon-set', url: 'javascript:;', subMenus: [
      { name: '基础参数配置', url: '/admin/general/website' },
      { name: '海外改造配置', url: '/admin/general/overseas' },
      { name: '概率版本快照', url: '/admin/compliance/probability_version' },
    ]},
    { name: '盲盒管理', icon: 'layui-icon-gift', url: 'javascript:;', subMenus: [
      { name: '盲盒列表', url: '/admin/blind_box/index' },
      { name: '盲盒商品', url: '/admin/blind_box_goods/index' },
      { name: '概率组', url: '/admin/odds_group/index' },
      { name: '概率项', url: '/admin/odds_item/index' },
    ]},
    { name: '客户管理', icon: 'layui-icon-user', url: 'javascript:;', subMenus: [
      { name: '客户列表', url: '/admin/member/index' },
      { name: '提现列表', url: '/admin/member_withdrawal/index' },
    ]},
    { name: '订单管理', icon: 'layui-icon-list', url: 'javascript:;', subMenus: [
      { name: '盲盒订单', url: '/admin/blind_box_order/index' },
      { name: '商品订单', url: '/admin/goods_order/index' },
      { name: '中奖记录', url: '/admin/prize_record/index' },
    ]},
    { name: '财务管理', icon: 'layui-icon-dollar', url: 'javascript:;', subMenus: [
      { name: '资金日志', url: '/admin/money_log/index' },
      { name: '充值订单', url: '/admin/recharge_order/index' },
    ]},
    { name: '商城管理', icon: 'layui-icon-cart', url: 'javascript:;', subMenus: [
      { name: '商品列表', url: '/admin/goods/index' },
      { name: '商品分类', url: '/admin/goods_category/index' },
    ]},
    { name: '营销管理', icon: 'layui-icon-tag', url: 'javascript:;', subMenus: [
      { name: '优惠券模板', url: '/admin/coupon_template/index' },
      { name: '用户优惠券', url: '/admin/member_coupon/index' },
    ]},
    { name: '系统管理', icon: 'layui-icon-set-sm', url: 'javascript:;', subMenus: [
      { name: '管理员列表', url: '/admin/admin/index' },
      { name: '权限组', url: '/admin/auth_group/index' },
      { name: '操作日志', url: '/admin/admin_audit_log/index' },
    ]},
  ];

  // 根据角色过滤菜单
  let menu = allMenu;
  if (role === 'editor') {
    menu = allMenu.filter(m => ['管理首页', '盲盒管理', '系统设置', '商城管理'].includes(m.name));
  } else if (role === 'viewer') {
    menu = allMenu.filter(m => ['管理首页', '盲盒管理', '客户管理', '订单管理'].includes(m.name));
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
    if (!id) return res.json({ code: 400, msg: '缺少投诉ID' });
    const complaint = db.prepare('SELECT * FROM complaint WHERE id = ?').get(id);
    if (!complaint) return res.json({ code: 404, msg: '投诉不存在' });
    if (![1, 2, 3].includes(status)) {
      return res.json({ code: 400, msg: '无效的处理状态' });
    }
    db.prepare('UPDATE complaint SET status = ?, reply = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(status, reply || '', id);
    // 记录处理消息
    if (reply) {
      db.prepare('INSERT INTO complaint_message (complaint_id, member_id, content, created_at) VALUES (?, ?, ?, datetime(\'now\'))')
        .run(id, 0, `[管理员处理] ${reply}`);
    }
    // 补偿金额：给用户加款并记录流水（分单位）
    // R22-P1-01: 按目标钱包币种转换金额
    if (compensation && compensation > 0 && status === 2) {
      const { toCents } = require('../lib/money');
      const member = db.prepare('SELECT balance, currency_code FROM member WHERE id = ?').get(complaint.member_id);
      if (member) {
        const currency = String(member.currency_code || 'CNY').trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(currency)) {
          return res.json({ code: 400, msg: '会员币种不合法', data: null });
        }
        const compensationCents = toCents(compensation, currency);
        const beforeBal = member.balance;
        const afterBal = beforeBal + compensationCents;
        db.prepare('UPDATE member SET balance = ? WHERE id = ?').run(afterBal, complaint.member_id);
        db.prepare('INSERT INTO money_log (member_id, type, amount, before_bal, after_bal, remark, ref_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))')
          .run(complaint.member_id, 'complaint_compensation', compensationCents, beforeBal, afterBal, `投诉补偿 #${id}`, `C${id}`);
      }
    }
    res.json({ code: 200, msg: '处理成功', data: { id } });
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
    if (!Array.isArray(reasons)) return res.json({ code: 400, msg: '无效的配置数据' });
    const update = db.prepare('UPDATE complaint_reason SET reason_text = ?, reason_text_en = ?, reason_text_es = ?, status = ? WHERE id = ?');
    for (const r of reasons) {
      if (r.id) {
        update.run(r.reason_text || '', r.reason_text_en || '', r.reason_text_es || '', r.status ?? 1, r.id);
      }
    }
    res.json({ code: 200, msg: '配置保存成功', data: null });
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
      { key: 'login_log', name: '登录日志', desc: '清理30天前的登录记录', count: db.prepare('SELECT COUNT(*) c FROM admin_log WHERE created_at < datetime(\'now\', \'-30 days\')').get().c },
      { key: 'operation_log', name: '操作日志', desc: '清理90天前的操作记录', count: db.prepare('SELECT COUNT(*) c FROM admin_audit_log WHERE created_at < datetime(\'now\', \'-90 days\')').get().c },
      { key: 'draw_audit', name: '开奖审计', desc: '清理180天前的开奖记录', count: db.prepare('SELECT COUNT(*) c FROM draw_audit WHERE created_at < datetime(\'now\', \'-180 days\')').get().c },
      { key: 'money_log', name: '资金日志', desc: '清理1年前已结算的流水', count: db.prepare('SELECT COUNT(*) c FROM money_log WHERE created_at < datetime(\'now\', \'-1 year\')').get().c },
      { key: 'risk_alert', name: '风控预警', desc: '清理已读且超过30天的预警', count: db.prepare('SELECT COUNT(*) c FROM risk_alert WHERE is_read = 1 AND created_at < datetime(\'now\', \'-30 days\')').get().c },
      { key: 'security_protect_log', name: '安全日志', desc: '清理90天前的安全拦截记录', count: db.prepare('SELECT COUNT(*) c FROM security_protect_log WHERE created_at < datetime(\'now\', \'-90 days\')').get().c },
    ];
    const logs = db.prepare('SELECT * FROM admin_audit_log WHERE action = \'data_clean\' ORDER BY id DESC LIMIT 20').all();
    res.json({ code: 200, msg: 'success', data: { items, logs } });
  } catch (e) {
    res.json(require('../lib/security').errorBody(e, 500));
  }
});

// 执行数据清理
router.post('/data_clean/execute', adminAuth, resourcePermission('data_clean','execute'), (req, res) => {
  const db = getDB();
  try {
    const { key } = req.body;
    if (!key) return res.json({ code: 400, msg: '缺少清理类型' });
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
        return res.json({ code: 400, msg: '无效的清理类型' });
    }
    // 记录审计
    db.prepare('INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, details, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(req.admin?.id || 0, req.admin?.username || 'system', 'data_clean', key, `deleted:${deleted}`);
    res.json({ code: 200, msg: `清理完成，删除 ${deleted} 条`, data: { key, deleted } });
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
    if (!group) return res.json({ code: 404, msg: '角色不存在' });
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
    const { role_id, permissions } = req.body;
    if (!role_id) return res.json({ code: 400, msg: '缺少角色ID' });
    if (!Array.isArray(permissions)) return res.json({ code: 400, msg: '权限格式错误' });
    const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(role_id);
    if (!group) return res.json({ code: 404, msg: '角色不存在' });
    db.prepare('UPDATE auth_group SET rules = ? WHERE id = ?').run(JSON.stringify(permissions), role_id);
    res.json({ code: 200, msg: '权限保存成功', data: { role_id, count: permissions.length } });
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
    res.json({ code: 200, msg: '保存成功', data: { count: Object.keys(config).length } });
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
    res.json({ code: 200, msg: '保存成功', data: { count: Object.keys(config).length } });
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
    res.json({ code: 200, msg: '保存成功', data: { count: Object.keys(config).length } });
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

module.exports = router;
