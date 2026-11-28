/**
 * 管理员鉴权中间件
 *
 * 批次 A：R2-P0-01 修复
 * - 统一管理员鉴权（JWT + 角色 + 实时状态）
 * - RBAC 权限校验
 * - 资源白名单（显式允许的表/字段）
 * - 审计日志
 */
const jwt = require('jsonwebtoken');
const { getDB } = require('../lib/db');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('[FATAL] JWT_SECRET 环境变量未配置，服务无法启动');
  process.exit(1);
}

// 管理员资源权限映射
// 每个角色可访问的表和操作
const ROLE_PERMISSIONS = {
  superadmin: {
    tables: '*', // 所有表
    operations: ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export', 'import'],
  },
  admin: {
    tables: '*', // R3-P2-01: 扩展为所有表（与 admin-crud 白名单一致）
    operations: ['list', 'detail', 'create', 'update', 'delete', 'batchDelete'],
  },
  editor: {
    tables: [
      'blind_box', 'blind_box_goods', 'odds_group', 'odds_item', 'probability_version',
      'goods', 'goods_category', 'goods_menu', 'goods_order',
      'member', 'member_address', 'member_bank', 'member_coupon', 'member_level',
      'coupon_template', 'coupon_shop', 'coupon_integral', 'coupon',
      'sys_config', 'config_website', 'config_overseas', 'config_base',
      'advert', 'front_button', 'notice', 'news', 'news_category',
      'agreement', 'short_link', 'upload_file', 'upload_files',
    ],
    operations: ['list', 'detail', 'create', 'update'],
  },
  viewer: {
    tables: [
      'blind_box', 'blind_box_goods', 'odds_group', 'odds_item', 'probability_version',
      'member', 'goods', 'goods_category', 'blind_box_order', 'prize_record',
      'money_log', 'recharge_order', 'goods_order', 'member_address',
      'coupon_template', 'member_coupon', 'sys_config', 'admin', 'auth_group',
    ],
    operations: ['list', 'detail'],
  },
};

// 敏感字段（任何角色都不返回）
const SENSITIVE_FIELDS = ['password', 'password_hash', 'salt', 'secret', 'api_key', 'token'];

// 只读表（不允许 create/update/delete）
// LOOP-K N22（G-54/G-81）：上游账户功能关闭后，对应表一并只读——券体系、任务、会员等级、旧签到记录
const READONLY_TABLES = ['money_log', 'prize_record', 'blind_box_order', 'probability_version', 'withdrawal', 'member_bank',
  'coupon', 'coupon_template', 'coupon_shop', 'coupon_integral', 'member_coupon', 'task', 'member_task', 'member_level', 'member_consumption_level', 'member_qiandao_log'];

// 只能经专用接口改动的表（LOOP-K N03 / G-26）：盒价与槽位只允许走带期望价值守卫的专用接口，
// 通用增删改的 import / delete / batchDelete 一律拒绝（create/update/batchUpdate/batchStatus 另有守卫）
const PROTECTED_TABLES = ['blind_box', 'blind_box_goods'];

// 通用增删改永不可写列（LOOP-K N03 / G-26）：资金列与会员口令列只能经专用接口改动
// N49（G-26）：admin.password 同列——管理员改密只走 POST /admin/password/change
const NEVER_WRITABLE_COLUMNS = {
  member: ['balance', 'freeze_balance', 'integral', 'commission_income', 'balance_mx', 'prize_cash', 'password'],
  admin: ['password'],
};

// L48（G-83）：角色层级——rank 从 auth_group.rules 实时推导（与登录角色判定同形状；不信任 JWT role——令牌可陈旧）
function groupRank(rulesJson) {
  let rules = [];
  try { rules = JSON.parse(rulesJson || '[]'); } catch { return 0; }
  if (!Array.isArray(rules)) return 0;
  if (rules.includes('*')) return 3; // superadmin
  if (rules.some((r) => typeof r === 'string' && (r.endsWith('.*') || r.includes('.delete') || r.includes('.batchDelete')))) return 2; // admin
  if (rules.some((r) => typeof r === 'string' && (r.includes('.list') || r.includes('.detail') || r.includes('.create') || r.includes('.update')))) return 1; // editor
  return 0;
}

// L48（G-83）：启用中的超管 id 列表（逐行解析 rules，不做 LIKE 匹配）
function enabledSuperIds(db) {
  return db.prepare('SELECT id, group_id FROM admin WHERE status = 1').all()
    .filter((a) => {
      const g = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(a.group_id);
      return groupRank(g && g.rules) === 3;
    })
    .map((a) => a.id);
}

// L48（G-83）：拒绝写审计（action=escalation_blocked）——守卫拒绝均留痕
function logEscalationBlock(db, req, reason, info) {
  try {
    ensureAuditTable(db);
    writeAudit(db, req.admin, 'escalation_blocked', info.table, (info.ids || []).join(','), { reason, ...info }, req);
  } catch (e) {
    console.error('escalation audit failed:', e.message);
  }
}

/**
 * L48（G-83）：自我扩权封堵守卫。返回 null=放行；否则 { code, msg }（业务码随 res.json 下发）。
 *   语义：①admin/auth_group 批量与导入一律拒绝；②非超管不得做角色指派（group_id）/角色规则（auth_group 写）；
 *        ③任何角色（含超管）不得经通用写入口改自己的 group_id；④目标 rank 高于自身 → 拒；
 *        ⑤操作后不得留下零启用超管（delete/停用）→ 409。
 * rank 全部按库实况（auth_group.rules）推导，逐请求裁决——并发下无 TOCTOU 宽窗（better-sqlite3 同步执行）。
 */
function escalationGuard(db, req, { table, ids, changes, op }) {
  const actor = req.admin || {};
  const actorGroup = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(actor.group_id);
  const actorRank = groupRank(actorGroup && actorGroup.rules);
  const actorIsSuper = actorRank === 3;
  const targetIds = (ids || []).map(Number).filter((n) => !Number.isNaN(n));
  const deny = (code, msg) => {
    logEscalationBlock(db, req, msg, { table, op, ids: targetIds, changes: changes || [], self: targetIds.includes(Number(actor.id)) });
    return { code, msg };
  };
  // ① 批量面封死（含批量导入）
  if ((table === 'admin' || table === 'auth_group') && (op === 'bulk' || op === 'import')) {
    return deny(403, 'ERR_ADMIN_BULK_FORBIDDEN: operacion masiva no permitida sobre ' + table);
  }
  // ② 角色规则改动仅超管
  if (table === 'auth_group' && !actorIsSuper) {
    return deny(403, 'ERR_ROLE_HIERARCHY: solo un superadministrador edita roles');
  }
  if (table === 'admin') {
    // ② 角色指派仅超管（create 场景无目标行，单独裁决——非超管建任何带组账号即拒）
    if (op === 'create' && (changes || []).includes('group_id') && !actorIsSuper) {
      return deny(403, 'ERR_ROLE_HIERARCHY: solo un superadministrador asigna grupos');
    }
    for (const id of targetIds) {
      // ③ 自改权限封堵（先于层级判定：改自己的组无论角色一律拒；口令已出白名单走专用接口）
      if (id === Number(actor.id) && op !== 'delete' && (changes || []).includes('group_id')) {
        return deny(403, 'ERR_ADMIN_SELF_LOCKED: no puedes modificar tu propio grupo');
      }
      // ② 角色指派仅超管（update 场景）
      if ((changes || []).includes('group_id') && !actorIsSuper) {
        return deny(403, 'ERR_ROLE_HIERARCHY: solo un superadministrador asigna grupos');
      }
      // ④ 越权目标：不得改动高于自身的管理员
      const t = db.prepare('SELECT group_id, status FROM admin WHERE id = ?').get(id);
      if (!t) continue;
      const tg = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(t.group_id);
      if (groupRank(tg && tg.rules) > actorRank) {
        return deny(403, 'ERR_ADMIN_TARGET_TOO_HIGH: objetivo con rango superior');
      }
    }
    // ⑤ 最后管理员：删除或停用后不得留下零启用超管
    const disabling = op === 'delete' || ((changes || []).includes('status') && Number(req.body && req.body.status) !== 1);
    if (disabling) {
      const involvedSuper = targetIds.some((id) => {
        const t = db.prepare('SELECT group_id, status FROM admin WHERE id = ?').get(id);
        if (!t) return false;
        const tg = db.prepare('SELECT rules FROM auth_group WHERE id = ?').get(t.group_id);
        return groupRank(tg && tg.rules) === 3;
      }) || (op === 'update' && targetIds.includes(Number(actor.id)) && groupRank(actorGroup && actorGroup.rules) === 3);
      if (involvedSuper) {
        const rest = enabledSuperIds(db).filter((id) => !targetIds.includes(id));
        if (!rest.length) return deny(409, 'ERR_LAST_ADMIN: no puede quedar sin superadministradores activos');
      }
    }
  }
  return null;
}

// 审计日志表
function ensureAuditTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      admin_username TEXT,
      action TEXT NOT NULL,
      resource TEXT,
      resource_id TEXT,
      details TEXT,
      ip TEXT,
      user_agent TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);
}

// 写审计日志
function writeAudit(db, admin, action, resource, resourceId, details, req) {  try {
    db.prepare(`
      INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details, ip, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      admin?.id || null,
      admin?.username || 'anonymous',
      action,
      resource,
      resourceId ? String(resourceId) : null,
      details ? JSON.stringify(details).substring(0, 2000) : null,
      req.ip || req.connection?.remoteAddress,
      req.headers['user-agent']?.substring(0, 500)
    );
  } catch (e) {
    console.error('Audit log write failed:', e.message);
  }
}

/**
 * 管理员鉴权中间件
 * 验证 JWT + 管理员角色 + 实时状态 + 实时权限组
 * 
 * R6-P1-06 修复：
 * - 从当前 auth_group.rules 解析权限，不使用 JWT 中的旧 role
 * - JWT 中的 group_id 与当前 admin.group_id 不一致时拒绝（会话撤销）
 * - 权限规则格式：["*"] 表示所有权限，["table.*"] 表示表所有操作，["table.operation"] 表示特定操作
 */
function adminAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const db = getDB();

  ensureAuditTable(db);

  if (!token) {
    writeAudit(db, null, 'auth_failed', req.path, null, { reason: 'no_token' }, req);
    return res.status(401).json({ code: 401, msg: 'Tu sesión ha expirado. Inicia sesión de nuevo.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // R3-P2-01: 支持所有管理员角色（superadmin/admin/editor/viewer）
    const validRoles = ['superadmin', 'admin', 'editor', 'viewer'];
    if (!validRoles.includes(decoded.role)) {
      writeAudit(db, decoded, 'auth_failed', req.path, null, { reason: 'not_admin' }, req);
      return res.status(403).json({ code: 403, msg: 'Se requieren permisos de administrador.' });
    }

    // 实时查询管理员状态（禁用即时生效）
    const admin = db.prepare('SELECT id, username, nickname, group_id, status, password, session_version FROM admin WHERE id = ?').get(decoded.id);
    if (!admin) {
      writeAudit(db, decoded, 'auth_failed', req.path, null, { reason: 'admin_not_found' }, req);
      return res.status(401).json({ code: 401, msg: 'El administrador no existe.' });
    }
    if (admin.status !== 1) {
      writeAudit(db, admin, 'auth_failed', req.path, null, { reason: 'admin_disabled' }, req);
      return res.status(403).json({ code: 403, msg: 'La cuenta de administrador está desactivada.' });
    }
    if(!require('../lib/session-state').valid('admin',admin,JWT_SECRET,decoded.auth_state)) {
      writeAudit(db,admin,'auth_failed',req.path,null,{reason:'session_revoked'},req);
      return res.status(401).json({code:401,msg:'Tu sesión ha expirado. Inicia sesión de nuevo.'});
    }
    delete admin.password;

    // R6-P1-06: 实时校验 group_id 一致性（会话撤销策略）
    // 如果 JWT 中的 group_id 与当前 admin.group_id 不一致，说明角色已变更，拒绝旧 Token
    if (decoded.group_id !== undefined && decoded.group_id !== admin.group_id) {
      writeAudit(db, admin, 'auth_failed', req.path, null, { reason: 'group_changed', jwt_group_id: decoded.group_id, current_group_id: admin.group_id }, req);
      return res.status(403).json({ code: 403, msg: 'Los permisos cambiaron. Inicia sesión de nuevo.' });
    }

    // R6-P1-06: 实时校验 auth_group 权限（从当前组解析权限规则）
    const group = db.prepare('SELECT * FROM auth_group WHERE id = ?').get(admin.group_id);
    if (!group || group.status !== 1) {
      writeAudit(db, admin, 'auth_failed', req.path, null, { reason: 'group_disabled' }, req);
      return res.status(403).json({ code: 403, msg: 'El grupo de permisos está desactivado.' });
    }

    // R6-P1-06: 从 auth_group.rules 解析权限（不再使用静态 ROLE_PERMISSIONS）
    let rules = [];
    try {
      rules = JSON.parse(group.rules || '[]');
    } catch (e) {
      console.error('Failed to parse auth_group.rules:', e.message);
      rules = [];
    }

    // 解析权限规则为 { tables: [], operations: [] } 格式
    const permissions = parseRules(rules);

    req.admin = admin;
    req.adminRole = decoded.role || 'viewer';
    req.adminGroup = group;
    req.adminPermissions = permissions;
    next();
  } catch (err) {
    writeAudit(db, null, 'auth_failed', req.path, null, { reason: 'invalid_token', error: err.message }, req);
    return res.status(401).json({ code: 401, msg: 'Token no válido o expirado.' });
  }
}

/**
 * R6-P1-06: 解析权限规则
 * 规则格式：
 * - ["*"] → 所有表的所有操作
 * - ["table.*"] → 表的所有操作
 * - ["table.operation"] → 表的特定操作
 * - ["table"] → 表的 list 和 detail 操作（默认只读）
 * - ["table1.*", "table2.list"] → 组合
 * 
 * 操作名称映射（兼容旧格式）：
 * - index → list
 * - level → detail
 * - goods → list
 * 
 * @param {string[]} rules - 权限规则数组
 * @returns {{ tables: string[], operations: string[] }}
 */
/**
 * R7修复: 解析权限规则为资源→动作映射
 * 保留资源与动作配对，避免并集导致的权限泄露
 * 
 * 规则格式：
 * - "*" → 所有资源的所有动作
 * - "table" → 该资源的 list 和 detail（默认只读）
 * - "table.action" → 该资源的指定动作
 * - "table.*" → 该资源的所有动作
 * 
 * 返回: { resources: { tableName: Set(actions) }, allResources: boolean, allActions: boolean }
 */
function parseRules(rules) {
  const resources = {}; // { tableName: Set(actions) }
  let allResources = false;
  let allActions = false;

  // 操作名称映射（兼容旧格式）
  const operationMap = {
    'index': 'list',
    'level': 'detail',
    'goods': 'list',
  };

  // 表名映射（兼容旧格式）
  const tableMap = {
    'box': 'blind_box',
    'member': 'member',
    'order': 'blind_box_order',
  };

  const ALL_OPERATIONS = ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'export', 'import'];

  for (const rule of rules) {
    if (rule === '*') {
      allResources = true;
      allActions = true;
      continue;
    }

    const parts = rule.split('.');
    if (parts.length === 1) {
      // 只有表名，如 "member" → 该表的 list 和 detail 操作（默认只读）
      const mappedTable = tableMap[parts[0]] || parts[0];
      if (!resources[mappedTable]) resources[mappedTable] = new Set();
      resources[mappedTable].add('list');
      resources[mappedTable].add('detail');
    } else if (parts.length === 2) {
      let [table, operation] = parts;
      // 映射表名
      table = tableMap[table] || table;
      if (!resources[table]) resources[table] = new Set();
      
      if (operation === '*') {
        // table.* → 该表的所有操作
        for (const op of ALL_OPERATIONS) {
          resources[table].add(op);
        }
      } else {
        // 映射操作名称
        const mappedOp = operationMap[operation] || operation;
        resources[table].add(mappedOp);
      }
    }
  }

  return {
    resources,
    allResources,
    allActions,
    // 兼容旧接口
    tables: allResources ? '*' : Object.keys(resources),
    operations: allActions ? ALL_OPERATIONS : [...new Set(Object.values(resources).flatMap(s => [...s]))],
  };
}

/**
 * RBAC 权限检查中间件
 * R7修复: 使用资源→动作映射检查，保留资源与动作配对
 * @param {string} operation - 操作类型：list/detail/create/update/delete/batchDelete
 */
function requirePermission(operation) {
  return (req, res, next) => {
    const { adminPermissions, params } = req;
    const table = params.table;

    if (!adminPermissions) {
      return res.status(403).json({ code: 403, msg: 'No tienes permisos para esta acción.' });
    }

    // R7修复: 检查资源→动作配对权限
    let hasPermission = false;
    if (adminPermissions.allResources && adminPermissions.allActions) {
      // 通配符权限
      hasPermission = true;
    } else if (['reconciliation', 'arbitrate', 'batch_compensate', 'stats'].includes(operation)) {
      // 运营操作：只要有 member 资源的任意权限即可
      hasPermission = adminPermissions.resources && adminPermissions.resources[table];
    } else if (adminPermissions.resources && adminPermissions.resources[table]) {
      // 检查该资源是否允许该动作
      hasPermission = adminPermissions.resources[table].has(operation);
    }

    if (!hasPermission) {
      writeAudit(getDB(),req.admin,'permission_denied',table,req.body?.id || null,{operation},req);
      return res.status(403).json({ code: 403, msg: `Sin permiso para ${table}.${operation}` });
    }

    // 只读表检查
    // 只读表检查（N49：七个写入口全拦——此前只拦四个）
    if (READONLY_TABLES.includes(table) && ['create', 'update', 'delete', 'batchDelete', 'batchUpdate', 'batchStatus', 'import'].includes(operation)) {
      writeAudit(getDB(),req.admin,'permission_denied',table,req.body?.id || null,{operation,reason:'readonly'},req);
      return res.status(403).json({ code: 403, msg: `${table} es una tabla de solo lectura` });
    }

    next();
  };
}

/**
 * 字段过滤中间件
 * 从响应中移除敏感字段
 */
function filterSensitiveFields(data) {
  if (!data) return data;
  if (Array.isArray(data)) return data.map(item => filterSensitiveFields(item));
  if (typeof data !== 'object') return data;

  const filtered = {};
  for (const [key, value] of Object.entries(data)) {
    const secretSetting=key==='value' && typeof data.key==='string' && /password|secret|token|(?:api|private)[_-]?key/i.test(data.key);
    if (SENSITIVE_FIELDS.includes(key) || /password|secret|token|(?:api|private)[_-]?key|authorization|cookie/i.test(key) || secretSetting) {
      filtered[key] = '[REDACTED]';
    } else {
      filtered[key] = filterSensitiveFields(value);
    }
  }
  return filtered;
}

/**
 * 审计中间件
 * @param {string} action - 操作名称
 */
function audit(action) {
  return (req, res, next) => {
    const originalJson = res.json;
    res.json = function (body) {
      // 恢复原始 json 方法
      res.json = originalJson;

      // Preserve the result category; an HTTP200 business rejection is never labelled success.
      {
        const db = getDB();
        writeAudit(
          db,
          req.admin,
          action,
          req.params.table || req.path,
          req.body?.id || req.body?.role_id || req.params.id,
          { method:req.method,body:filterSensitiveFields(req.body),http_code:res.statusCode,business_code:body?.code,
            outcome:res.statusCode<400 && [0,1,200].includes(body?.code)?'success':'failure' },
          req
        );
      }

      return originalJson.call(this, body);
    };
    // N49（G-82）：非 JSON 响应（res.send 送出的 CSV/ZIP）同样落一行审计——挂 send 钩子（幂等：json 与 send 只会走其一）
    const originalSend = res.send;
    res.send = function (body) {
      res.send = originalSend;
      try {
        const db = getDB();
        writeAudit(db, req.admin, action, req.params.table || req.path, null,
          { method: req.method, http_code: res.statusCode, outcome: res.statusCode < 400 ? 'success' : 'failure', non_json: true }, req);
      } catch { /* 审计失败不阻断响应 */ }
      return originalSend.call(this, body);
    };
    next();
  };
}

// ─────────── N49（G-82）：权限目录（页面与后端共用的唯一清单） ───────────
// 资源.动作 → 方法 路径。包含：专用路由（admin-*.js）+ 通用增删改（表.动作，表取 admin-crud 的 ALLOWED_TABLES）。
const CRUD_TABLES = require('../routes/admin-crud-tables');
const CRUD_ACTIONS = ['list', 'detail', 'create', 'update', 'delete', 'batchDelete', 'batchUpdate', 'batchStatus', 'export', 'import'];
const READONLY_CRUD_TABLES = ['prize_record', 'money_log', 'blind_box_order', 'probability_version', 'withdrawal', 'member_bank', 'admin_log', 'upload_files'];
const SPECIAL_RESOURCES = {
  cashout: ['list', 'update'],
  boxmeta: ['list', 'update'],
  digital_code: ['list', 'update'],
  recycle_rate: ['list', 'update'],
  mx_channel: ['list', 'update'],
  region_config: ['list', 'update'],
  banner: ['list', 'update'],
  dashboard: ['list'],
  agency: ['list', 'update', 'export'],
  campaign: ['list', 'update', 'export'],
  track: ['list', 'update', 'export'],
  risk_rule: ['list', 'update'],
  creative: ['list', 'update'],
  wallet_grant: ['list', 'create', 'update'],
  mx_shipping: ['list', 'detail', 'update'],
  mx_kyc: ['list', 'detail', 'update'],
  mx_uif_report: ['list', 'update', 'export'],
  fair_open_record: ['list'],
  mxpay_order: ['list'],
  mx_wallet_ledger: ['list'],
  shipping_setting: ['list', 'update'],
  cashout_setting: ['list', 'update'],
  banner_setting: ['list', 'update'],
  service_config: ['list', 'update'],
  self_exclusion: ['list'],
  statistics_overall: ['list'],
  statistics_user_game_summary: ['list'],

  data_clean: ['list', 'update'],
  complaint: ['list', 'update'],
  complaint_reason: ['list', 'update'],
  config_website: ['list', 'update'],
  config_overseas: ['list', 'update'],
  security_protect_settings: ['list', 'update'],
};
function buildPermissionCatalog() {
  const catalog = {};
  for (const [res, actions] of Object.entries(SPECIAL_RESOURCES)) {
    for (const a of actions) catalog[`${res}.${a}`] = { resource: res, action: a };
  }
  for (const t of CRUD_TABLES) {
    const actions = READONLY_CRUD_TABLES.includes(t) ? ['list', 'detail', 'export'] : CRUD_ACTIONS;
    for (const a of actions) if (!catalog[`${t}.${a}`]) catalog[`${t}.${a}`] = { resource: t, action: a };
  }
  return catalog;
}
const PERMISSION_CATALOG = buildPermissionCatalog();

module.exports = {
  adminAuth,
  requirePermission,
  filterSensitiveFields,
  audit,
  parseRules,
  ROLE_PERMISSIONS,
  SENSITIVE_FIELDS,
  READONLY_TABLES,
  PROTECTED_TABLES,
  NEVER_WRITABLE_COLUMNS,
  // L48（G-83）：自我扩权封堵
  groupRank,
  enabledSuperIds,
  escalationGuard,
  // N49：resourcePermission = resourceAs 的别名（admin.js 既有用法；路由文件统一从本文件取具名绑定器）
  resourcePermission: (resource, action) => (req, res, next) => {
    req.params.table = resource;
    return requirePermission(action)(req, res, () => audit(action)(req, res, next));
  },
  PERMISSION_CATALOG,
};
