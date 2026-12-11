/**
 * 后台通用 CRUD 路由（安全版）
 *
 * R3-P1-05：扩展支持全部 93 页后台资源
 * - 统一管理员鉴权（adminAuth）
 * - RBAC 权限校验（requirePermission）
 * - 资源白名单（显式允许的表）
 * - 敏感字段过滤（filterSensitiveFields）
 * - 审计日志（audit）
 *
 * 协议：{code:0,msg,count,data} 列表 / {code:200,msg,data} 操作
 * 路径：/admin/<table>/<action>
 */
const express = require('express');
const { getDB } = require('../lib/db');
const { adminAuth, requirePermission, filterSensitiveFields, audit, PROTECTED_TABLES, NEVER_WRITABLE_COLUMNS, escalationGuard } = require('../middleware/admin-auth');

const router = express.Router();

// LOOP-K N03（G-26）：通用增删改永不可写列——请求体出现任一列即整个请求被拒，不允许静默忽略
function rejectNeverWritable(table, objects) {
  const forbidden = NEVER_WRITABLE_COLUMNS[table];
  if (!forbidden) return null;
  for (const obj of objects) {
    if (!obj || typeof obj !== 'object') continue;
    const hit = forbidden.find((c) => Object.prototype.hasOwnProperty.call(obj, c));
    if (hit) return hit;
  }
  return null;
}

// 排除系统表
const EXCLUDED_TABLES = ['sqlite_sequence', 'admin_audit_log'];

// 显式资源白名单（N49：与 routes/admin-crud-tables.js 为同一份清单——PERMISSION_CATALOG 亦从它生成）
const ALLOWED_TABLES = require('./admin-crud-tables');

// 允许写入的字段白名单（按表）
const ALLOWED_FIELDS = {
  blind_box: ['name', 'cover_image', 'desc_text', 'box_type', 'price', 'original_price', 'odds_group_id', 'buy_plan_id', 'stock', 'sales_count', 'status', 'sort', 'is_hot', 'is_new', 'extra_config'],
  blind_box_goods: ['box_id', 'goods_name', 'goods_image', 'image', 'image_bg', 'lottery_bg', 'goods_level', 'rate', 'probability', 'demo_rate', 'star_rate', 'stock', 'prize_value', 'sort', 'is_guarantee', 'row_type', 'odds_group_id', 'probability_version_id', 'odds_title_text', 'odds_sort_text', 'status', 'mx_meta'], // H03：MX 元数据（odds/value/cashout）后台可编辑
  blind_box_order: ['order_no', 'member_id', 'box_id', 'buy_count', 'unit_price', 'total_price', 'pay_type', 'coupon_id', 'coupon_discount', 'status', 'version_id', 'request_id', 'paid_at', 'drawn_at'],
  blind_box_buy: ['box_id', 'name', 'price', 'quantity', 'status', 'sort'],
  blind_box_lord_record: ['box_id', 'member_id', 'prize_id'],
  blind_box_match_guarantee_goods: ['name', 'rate', 'status', 'sort'],
  blind_box_match_probability: ['name', 'rate', 'status'],
  blind_box_match_win_record: ['user_id', 'match_id', 'prize_name'],
  odds_group: ['name', 'desc_text', 'status'],
  odds_item: ['id', 'group_id', 'title', 'title_en', 'title_es', 'rate', 'demo_rate', 'star_rate', 'active_rate', 'rate_field', 'sort', 'image', 'image_bg', 'lottery_bg', 'status', 'update_time'],
  probability_version: ['odds_group_id', 'version_code', 'snapshot_hash', 'snapshot_data', 'rate_sum', 'is_active'],
  prize_record: ['order_no', 'member_id', 'box_id', 'goods_id', 'goods_name', 'goods_image', 'goods_level', 'prize_value', 'status', 'exchange_integral', 'from_give_id', 'version_id', 'odds_id', 'odds_group_id', 'snapshot_hash', 'rate_at_draw', 'in_safe_box', 'address_id', 'goods_source_type'],
  prize_give_log: ['from_uid', 'to_uid', 'prize_id', 'note'],
  goods: ['category_id', 'name', 'cover', 'images', 'price', 'original_price', 'stock', 'sales', 'desc_text', 'status', 'sort', 'msrp_mx', 'msrp_source', 'weight_kg', 'length_cm', 'width_cm', 'height_cm'], // N47（G-14/G-35）：估值、来源与重量尺寸后台可编辑（写入口守卫在 admin-mx）
  goods_category: ['name', 'icon', 'sort', 'status', 'parent_id'],
  goods_menu: ['name', 'parent_id', 'status', 'sort'],
  goods_order: ['order_no', 'member_id', 'goods_id', 'qty', 'price', 'total', 'address_id', 'status', 'tracking_no'],
  integral_goods: ['name', 'image', 'integral', 'stock', 'status', 'sort'],
  integral_goods_category: ['name', 'status', 'sort'],
  integral_points_goods: ['name', 'points', 'stock', 'status'],
  integral_points_goods_category: ['name', 'status', 'sort'],
  // LOOP-K N03（G-26）：member 的资金列与口令列为「通用增删改永不可写」，已从白名单移除（只能经专用接口改动）
  member: ['mobile', 'email', 'username', 'nickname', 'avatar', 'gender', 'level_id', 'star_level', 'invite_code', 'inviter_id', 'status', 'is_demo', 'register_ip', 'last_login_ip', 'last_login_at', 'country_code', 'currency_code'],
  // L62（G-95）：member_address 归属列 member_id 出白名单（跨会员改地址=越权；地址只经会员专用接口改动归属）
  member_address: ['consignee', 'mobile', 'country', 'province', 'city', 'district', 'detail', 'postcode', 'is_default'],
  member_bank: ['member_id', 'bank_name', 'account_name', 'account_no', 'bank_code', 'country', 'is_default'],
  member_card: ['member_id', 'card_id', 'quantity', 'status', 'used_at', 'expired_at', 'obtained_at'],
  member_coupon: ['member_id', 'coupon_id', 'template_id', 'status', 'used_at', 'expired_at', 'obtained_at'],
  member_level: ['name', 'min_consume', 'discount', 'threshold', 'benefits', 'status'],
  member_consumption_level: ['name', 'threshold', 'rebate', 'status'],
  member_tag: ['name', 'color', 'status'],
  member_tag_rel: ['member_id', 'tag_id'],
  member_qiandao_log: ['member_id', 'date', 'reward'],
  money_log: ['member_id', 'type', 'amount', 'before_bal', 'after_bal', 'remark', 'ref_no'],
  popularize_log: ['inviter_id', 'invitee_id', 'earn_amount'],
  withdrawal: ['member_id', 'amount', 'bank_name', 'card_no', 'status'],
  recharge_order: ['order_no', 'member_id', 'amount', 'currency', 'pay_channel', 'pay_status', 'pay_at', 'extra'],
  coupon_template: ['name', 'type', 'value', 'min_amount', 'scope', 'total', 'per_limit', 'valid_days', 'start_at', 'end_at', 'status'],
  coupon_shop: ['name', 'amount', 'threshold', 'status'],
  coupon_integral: ['name', 'points', 'status'],
  coupon: ['name', 'type', 'amount', 'status'],
  card: ['name', 'type', 'status'],
  cdkey: ['code', 'reward_type', 'reward_val', 'total', 'used', 'start_at', 'end_at'],
  red_packet: ['code', 'amount', 'total', 'per_amount', 'used', 'start_at', 'end_at', 'status'],
  sys_reward: ['name', 'type', 'config', 'start_at', 'end_at', 'status'],
  task: ['name', 'reward', 'status'],
  newer_present: ['name', 'reward', 'status'],
  sys_config: ['key', 'value', 'group_name', 'label'],
  admin: ['username', 'nickname', 'group_id', 'status', 'last_login'], // N49（G-26/G-82）：password 出白名单——改密只走 POST /admin/password/change；通用写入口出现 admin.password → 400 整笔不写
  admin_log: ['admin_id', 'action', 'url', 'ip'],
  auth_group: ['name', 'rules', 'status'],
  front_button: ['key', 'label', 'icon', 'link', 'sort', 'status'],
  advert: ['position', 'name', 'image', 'link', 'sort', 'status', 'start_at', 'end_at'],
  agreement: ['type', 'title', 'content', 'name', 'keyword', 'title_en', 'title_es', 'content_en', 'content_es', 'sort', 'status'],
  notice: ['title', 'content', 'type', 'member_id', 'is_read', 'status'],
  news: ['title', 'content', 'category_id', 'status'],
  news_category: ['name', 'status', 'sort'],
  short_link: ['code', 'target_url', 'click_count', 'status'],
  upload_file: ['filename', 'path', 'size'],
  upload_files: ['name', 'path', 'size'],
  app_version: ['platform', 'version', 'download_url', 'is_force', 'change_log'],
  currency: ['code', 'name', 'symbol', 'status', 'sort'],
  currency_rate: ['from_code', 'to_code', 'rate', 'updated_at'],
  country_currency: ['country_code', 'country_name', 'currency_id', 'status'],
  exchange_rate: ['from_currency', 'to_currency', 'rate'],
  system_bank: ['name', 'code', 'status'],
  version_manager: ['version', 'changelog', 'force', 'status'],
  welfare_pool: ['name', 'threshold', 'current_val', 'status', 'pool_name', 'pool_name_en', 'pool_name_es', 'cover', 'image', 'box_id', 'daily_consumption', 'desc_text', 'desc_en', 'desc_es'],
  welfare_room: ['name', 'password', 'status', 'member_id', 'creator_id', 'member_count'],
  welfare_room_goods: ['room_id', 'goods_id', 'qty'],
  risk_alert: ['type', 'level', 'member_id', 'content', 'is_read', 'status'],
  risk_settings: ['key', 'value'],
  security_protect_log: ['user_id', 'type', 'reason'],
  security_protect_settings: ['key', 'value'],
  security_log: ['user_id', 'type', 'reason'],
  payment_risk_log: ['order_no', 'risk_type'],
  payment_chargeback_log: ['order_no', 'reason'],
  compliance_region: ['region_code', 'region_name', 'policy', 'status'],
  draw_audit: ['box_id', 'user_id', 'prize_name', 'rate'],
  complaint: ['member_id', 'order_no', 'type', 'content', 'images', 'status', 'reply', 'created_at', 'updated_at'],
  complaint_reason: ['order_category', 'reason_text', 'reason_text_en', 'reason_text_es', 'sort', 'status'],
  complaint_message: ['complaint_id', 'member_id', 'content', 'created_at'],
  tower_level: ['level', 'name', 'pass_rate', 'reward', 'status', 'sort'],
  tower_levels: ['level', 'name', 'pass_rate', 'reward', 'status', 'sort'],
  lord_record: ['box_id', 'member_id', 'prize_id'],
  ddp_guarantee_goods: ['goods_name', 'goods_image', 'sort'],
  ddp_probability: ['box_id', 'win_rate', 'status'],
  ddp_record: ['member_id', 'box_id', 'is_win', 'prize_id'],
  cooperation: ['applicant', 'type', 'status'],
  cooperation_apply: ['applicant', 'type', 'status'],
  buy_plan: ['name', 'price', 'quantity', 'status'],
  qiandao_log: ['user_id', 'day', 'reward'],
  rank_info: ['user_id', 'rank', 'value', 'date'],
  rank_prize_log: ['member_id', 'prize_type', 'prize_val', 'rank_date'],
  consumption_level: ['name', 'threshold', 'rebate', 'status'],
  idempotency_log: ['member_id', 'type', 'request_id', 'body_hash', 'result_json'],
  // 配置表
  config_website: ['key', 'value', 'group_name', 'label'],
  config_overseas: ['key', 'value', 'group_name', 'label'],
  config_base: ['key', 'value', 'group_name', 'label'],
  config_canshu: ['key', 'value', 'group_name', 'label'],
  config_email: ['key', 'value', 'group_name', 'label'],
  config_freight: ['region', 'price'],
  config_upload: ['key', 'value', 'group_name', 'label'],
  config_maintenance: ['enabled', 'message'],
  config_recharge: ['name', 'amount', 'bonus'],
  config_transfer: ['key', 'value', 'group_name', 'label'],
  config_qiandao: ['day', 'reward'],
  config_fenxiao: ['key', 'value', 'group_name', 'label'],
  config_short_link: ['key', 'value', 'group_name', 'label'],
  config_admin_safe: ['key', 'value', 'group_name', 'label'],
  compliance_region: ['region_code', 'region_name', 'policy', 'status'],
};

function getWritableFields(db, table) {
  if (ALLOWED_FIELDS[table]) return ALLOWED_FIELDS[table];
  // 对于未明确配置的表，允许所有字段（除了 id）
  return getColumns(db,table).map(c=>c.name).filter(n=>n!=='id');
}

function filterFields(body, allowedFields) {
  if (!allowedFields) {
    // 未配置白名单时，允许所有字段（除了 id）
    const filtered = {};
    for (const key of Object.keys(body)) {
      if (key !== 'id') {
        filtered[key] = body[key];
      }
    }
    return filtered;
  }
  
  const filtered = {};
  for (const key of Object.keys(body)) {
    if (allowedFields.includes(key)) {
      filtered[key] = body[key];
    }
  }
  return filtered;
}

function isValidTable(table) {
  return ALLOWED_TABLES.includes(table);
}

function getColumns(db, table) {
  return db.prepare(`PRAGMA table_info(${table})`).all();
}

function buildWhere(query, columns) {
  const where = [];
  const params = [];
  for (const col of columns) {
    if (query[col.name] !== undefined && query[col.name] !== '') {
      // 文本列按「包含」匹配（手机号片段、名称关键字），% 与 _ 按字面处理；其它类型保持精确相等
      if (/\b(TEXT|CHAR|CLOB)\b/i.test(col.type || '')) {
        where.push(`${col.name} LIKE ? ESCAPE '\\'`);
        params.push('%' + String(query[col.name]).replace(/[\\%_]/g, (c) => '\\' + c) + '%');
      } else {
        where.push(`${col.name} = ?`);
        params.push(query[col.name]);
      }
    }
  }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', params };
}

// 数据库约束失败 → 400 + ERR_ 业务码（后台消息映射按 ERR_ 前缀中文化）；非约束错误原样抛出走统一 500
const constraintKind = (err) => { const m = String((err && err.code) || '').match(/^SQLITE_CONSTRAINT_([A-Z]+)$/); return m ? m[1] : null; };
const columnOf = (msg) => { const m = String(msg || '').match(/constraint failed: (?:[\w"]+\.)?([\w"]+)/); return m ? m[1].replace(/"/g, '') : ''; };

function writeError(err) {
  const kind = constraintKind(err);
  if (!kind) return null;
  if (kind === 'NOTNULL') return 'ERR_REQUIRED_FIELD: ' + columnOf(err.message);
  if (kind === 'FOREIGNKEY') return 'ERR_INVALID_REFERENCE';
  if (kind === 'UNIQUE' || kind === 'PRIMARYKEY') return 'ERR_DUPLICATE_VALUE: ' + columnOf(err.message);
  return 'ERR_CONSTRAINT_' + kind;
}

// 删除被其它表的记录引用时：400 + ERR_IN_USE（此前是未捕获的 500）
function deleteError(err) {
  const kind = constraintKind(err);
  if (!kind) return null;
  return kind === 'FOREIGNKEY' ? 'ERR_IN_USE' : 'ERR_CONSTRAINT_' + kind;
}

// === 路由定义（全部需要管理员鉴权） ===

router.get('/:table/capabilities',adminAuth,requirePermission('list'),(req,res)=>{
  const table=req.params.table;
  if(!isValidTable(table))return res.json({code:400,msg:'Nombre de tabla no válido.',data:null});
  const p=req.adminPermissions;
  const operations=p.allResources && p.allActions?['list','detail','create','update','delete','batchDelete','batchUpdate','batchStatus','export','import']:[...(p.resources[table] || [])];
  const readonly=require('../middleware/admin-auth').READONLY_TABLES.includes(table);
  const protectedTable=require('../middleware/admin-auth').PROTECTED_TABLES.includes(table); // LOOP-K N03（G-26）
  const filtered=readonly
    ?operations.filter(x=>!['create','update','delete','batchDelete','batchUpdate','batchStatus','import'].includes(x))
    :protectedTable?operations.filter(x=>!['import','delete','batchDelete'].includes(x)):operations;
  // L48（G-83）：admin / auth_group 的批量与导入被 escalationGuard 一律拒绝——能力集不再宣告这几项，按钮随之不出现
  const shown=(table==='admin'||table==='auth_group')?filtered.filter(x=>!['import','batchDelete','batchUpdate','batchStatus'].includes(x)):filtered;
  return res.json({code:200,data:{operations:shown,readonly}});
});

function listRows(req,res){
  const {table}=req.params,db=getDB();
  if(!isValidTable(table))return res.json({code:400,msg:'Nombre de tabla no válido.',count:0,data:[]});
  const columns=getColumns(db,table),{where,params}=buildWhere(req.query,columns);
  const orderBy=req.query.order_by || 'id',direction=String(req.query.sort_order || 'DESC').toUpperCase();
  if(!columns.some(c=>c.name===orderBy) || !['ASC','DESC'].includes(direction))return res.json({code:400,msg:'Campo u orden de clasificación no válido.',data:null});
  const page=Number(req.query.page || 1),limit=Number(req.query.limit || 20);
  if(!Number.isSafeInteger(page) || page<1 || page>1000000 || !Number.isSafeInteger(limit) || limit<1 || limit>100)return res.json({code:400,msg:'Paginación no válida.',data:null});
  const list=db.prepare(`SELECT * FROM ${table} ${where} ORDER BY "${orderBy}" ${direction},id ${direction} LIMIT ? OFFSET ?`).all(...params,limit,(page-1)*limit);
  const count=db.prepare(`SELECT COUNT(*) c FROM ${table} ${where}`).get(...params).c;
  res.json({code:0,msg:'',count,data:filterSensitiveFields(list)});
}
router.get('/:table/export',adminAuth,requirePermission('export'),audit('export'),listRows);

// 列表
router.get('/:table/list', adminAuth, requirePermission('list'), audit('list'), (req, res) => {
  return listRows(req,res);

});

// 详情
router.get('/:table/detail', adminAuth, requirePermission('detail'), audit('detail'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) {
    return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  }
  const { id } = req.query;
  if (!id) return res.json({ code: 400, msg: 'Falta el ID.' });
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!row) return res.json({ code: 404, msg: 'El registro no existe.' });
  res.json({ code: 200, msg: 'Consulta exitosa.', data: filterSensitiveFields(row) });
});

// 创建
router.post('/:table/create', adminAuth, requirePermission('create'), audit('create'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) {
    return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  }
  // LOOP-K N03（G-26）：永不可写列整单拒绝
  const nwHit = rejectNeverWritable(table, [req.body]);
  if (nwHit) return res.json({ code: 400, msg: 'ERR_FIELD_NOT_WRITABLE', data: { field: nwHit } });
  const allowed = getWritableFields(db, table);
  const body = filterFields(req.body, allowed);
  // LOOP-K N03（G-26）：新建盒子一律下架——显式写入 status=0，不依赖表默认值，请求体带 status:1 也不生效
  if (table === 'blind_box') body.status = 0;
  // N49（G-26）：新建管理员仍可带明文口令（password/create 专用路径），落库前哈希
  if (table === 'admin' && body.password && !/^\$2[aby]\$\d{2}\$/.test(body.password)) body.password = require('bcryptjs').hashSync(body.password, 10);
  const keys = Object.keys(body).filter(k => k !== 'id');
  if (!keys.length) return res.json({ code: 400, msg: 'Datos vacíos o campo no permitido.' });
  // L48（G-83）：自我扩权封堵——create 裁决（非超管建超管等）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: [], changes: keys, op: 'create' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const cols = keys.join(', ');
  const vals = keys.map(() => '?').join(', ');
  const params = keys.map(k => body[k]);
  const result = db.prepare(`INSERT INTO ${table} (${cols}) VALUES (${vals})`).run(...params);
  res.json({ code: 200, msg: 'Creado correctamente.', data: { id: result.lastInsertRowid } });
});

// 更新
router.post('/:table/update', adminAuth, requirePermission('update'), audit('update'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) {
    return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  }
  // H4: 汇率修改访问控制——仅 superadmin 可修改
  if (table === 'currency_rate') {
    const rules = req.adminPermissions;
    if (!rules.allResources || !rules.allActions) {
      return res.json({ code: 403, msg: 'Cambiar el tipo de cambio requiere superadministrador.', data: null });
    }
  }
  const { id, ...rawBody } = req.body;
  if (!id) return res.json({ code: 400, msg: 'Falta el ID.' });
  // LOOP-K N03（G-26）：永不可写列整单拒绝
  const nwHit = rejectNeverWritable(table, [rawBody]);
  if (nwHit) return res.json({ code: 400, msg: 'ERR_FIELD_NOT_WRITABLE', data: { field: nwHit } });
  const allowed = getWritableFields(db, table);
  const body = filterFields(rawBody, allowed);
  const keys = Object.keys(body).filter(k => k !== 'id');
  if (!keys.length) return res.json({ code: 400, msg: 'Datos vacíos o campo no permitido.' });
  // L48（G-83）：自我扩权封堵——update 裁决（改动列作为 changes）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: [id], changes: keys, op: 'update' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  let set = keys.map(k => `${k} = ?`).join(', ');
  if(table==='admin' && keys.some(k=>['group_id','status'].includes(k)))set+=', session_version = session_version + 1'; // N49：password 已出白名单（改密走专用接口）
  const params = keys.map(k => body[k]);
  // H4: 汇率修改审计——记录修改前后的值
  const rateAudit = {};
  if (table === 'currency_rate' && keys.includes('rate')) {
    const before = db.prepare('SELECT * FROM currency_rate WHERE id=?').get(id);
    if (before) {
      rateAudit.before = { from_code: before.from_code, to_code: before.to_code, rate: before.rate };
      rateAudit.after = { from_code: before.from_code, to_code: before.to_code, rate: body.rate };
    }
  }
  const result = db.transaction(()=>{
    const updated=db.prepare(`UPDATE ${table} SET ${set} WHERE id = ?`).run(...params,id);
    if(updated.changes && table==='auth_group' && keys.includes('status'))db.prepare('UPDATE admin SET session_version=session_version+1 WHERE group_id=?').run(id);
    // H4: 写入汇率修改审计日志
    if (table === 'currency_rate' && updated.changes && rateAudit.before) {
      // M32：统一出口
      require('../lib/audit').logEvent(db, { req, admin: req.admin, action: 'currency_rate_change', resource: 'currency_rate', resourceId: String(id), details: rateAudit });
    }
    return updated;
  }).immediate();
  if (result.changes === 0) return res.json({ code: 404, msg: 'El registro no existe.' });
  res.json({ code: 200, msg: 'Actualizado correctamente.', data: { id } });
});

// 删除
router.post('/:table/delete', adminAuth, requirePermission('delete'), audit('delete'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) {
    return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  }
  // LOOP-K N03（G-26）：盒表只能经专用接口改动
  if (PROTECTED_TABLES.includes(table)) return res.json({ code: 403, msg: 'ERR_PROTECTED_TABLE', data: null });
  const { id } = req.body;
  if (!id) return res.json({ code: 400, msg: 'Falta el ID.' });
  // L48（G-83）：自我扩权封堵——delete 裁决（最后管理员）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: [id], changes: [], op: 'delete' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const result = db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  if (result.changes === 0) return res.json({ code: 404, msg: 'El registro no existe.' });
  res.json({ code: 200, msg: 'Eliminado correctamente.' });
});

// 批量删除
router.post('/:table/batchDelete', adminAuth, requirePermission('batchDelete'), audit('batchDelete'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) {
    return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  }
  // LOOP-K N03（G-26）：盒表只能经专用接口改动
  if (PROTECTED_TABLES.includes(table)) return res.json({ code: 403, msg: 'ERR_PROTECTED_TABLE', data: null });
  // L48（G-83）：admin/auth_group 批量删除封死
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: req.body.ids || [], changes: [], op: 'bulk' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.length) return res.json({ code: 400, msg: 'Falta la lista de IDs.' });
  const placeholders = ids.map(() => '?').join(', ');
  const result = db.prepare(`DELETE FROM ${table} WHERE id IN (${placeholders})`).run(...ids);
  res.json({ code: 200, msg: `Eliminado correctamente: ${result.changes} registros`, data: { deleted: result.changes } });
});

// 批量更新
router.post('/:table/batchUpdate', adminAuth, requirePermission('update'), audit('batchUpdate'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  // L48（G-83）：admin/auth_group 批量更新封死（绕过单行守卫的通路）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: req.body.ids || [], changes: [], op: 'bulk' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const { ids, data } = req.body;
  if (!Array.isArray(ids) || !ids.length) return res.json({ code: 400, msg: 'Falta la lista de IDs.' });
  if (!data || typeof data !== 'object') return res.json({ code: 400, msg: 'Faltan los datos a actualizar.' });
  // LOOP-K N03（G-26）：永不可写列整单拒绝 + 与 create/update 一致走字段白名单（此前按表真实列放行）
  const nwHit = rejectNeverWritable(table, [data]);
  if (nwHit) return res.json({ code: 400, msg: 'ERR_FIELD_NOT_WRITABLE', data: { field: nwHit } });
  const allowed = getWritableFields(db, table);
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const updates = {};
  for (const [k, v] of Object.entries(data)) {
    if (allowed.includes(k) && columns.includes(k) && k !== 'id') updates[k] = v;
  }
  if (!Object.keys(updates).length) return res.json({ code: 400, msg: 'No hay campos para actualizar.' });
  const setClause = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  const placeholders = ids.map(() => '?').join(', ');
  const result = db.prepare(`UPDATE ${table} SET ${setClause} WHERE id IN (${placeholders})`).run(...Object.values(updates), ...ids);
  res.json({ code: 200, msg: `Actualizado correctamente: ${result.changes} registros`, data: { updated: result.changes } });
});

// 批量启用/禁用
router.post('/:table/batchStatus', adminAuth, requirePermission('update'), audit('batchStatus'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  // L48（G-83）：admin/auth_group 批量启停封死（最后管理员不可被批量停用绕过）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: req.body.ids || [], changes: ['status'], op: 'bulk' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const { ids, status } = req.body;
  if (!Array.isArray(ids) || !ids.length) return res.json({ code: 400, msg: 'Falta la lista de IDs.' });
  if (status !== 0 && status !== 1) return res.json({ code: 400, msg: 'Valor de estado no válido.' });
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  if (!columns.includes('status')) return res.json({ code: 400, msg: 'La tabla no tiene el campo status.' });
  const placeholders = ids.map(() => '?').join(', ');
  const result = db.prepare(`UPDATE ${table} SET status = ? WHERE id IN (${placeholders})`).run(status, ...ids);
  res.json({ code: 200, msg: `Estado actualizado: ${result.changes} registros`, data: { updated: result.changes } });
});

// 导入
router.post('/:table/import', adminAuth, requirePermission('create'), audit('import'), (req, res) => {
  const { table } = req.params;
  const db = getDB();
  if (!isValidTable(table)) return res.json({ code: 400, msg: 'Nombre de tabla no válido.' });
  // LOOP-K N03（G-26）：盒表只能经专用接口改动
  if (PROTECTED_TABLES.includes(table)) return res.json({ code: 403, msg: 'ERR_PROTECTED_TABLE', data: null });
  // L48（G-83）：admin/auth_group 批量导入封死（卡面：批量导入均拒绝）
  if (table === 'admin' || table === 'auth_group') {
    const esc = escalationGuard(db, req, { table, ids: [], changes: [], op: 'import' });
    if (esc) return res.json({ code: esc.code, msg: esc.msg, data: null });
  }
  const { rows } = req.body;
  if (!Array.isArray(rows) || !rows.length) return res.json({ code: 400, msg: 'Faltan los datos de importación.' });
  // LOOP-K N03（G-26）：永不可写列整单拒绝 + 走字段白名单（此前按表真实列放行）
  const nwHit = rejectNeverWritable(table, rows);
  if (nwHit) return res.json({ code: 400, msg: 'ERR_FIELD_NOT_WRITABLE', data: { field: nwHit } });
  const allowed = getWritableFields(db, table);
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const insertable = columns.filter(c => c !== 'id' && allowed.includes(c));
  let inserted = 0;
  let failed = 0;
  const errors = [];
  db.transaction(() => {
    for (const row of rows) {
      try {
        const data = {};
        for (const k of insertable) {
          if (row[k] !== undefined) data[k] = row[k];
        }
        const keys = Object.keys(data);
        if (!keys.length) { failed++; continue; }
        const placeholders = keys.map(() => '?').join(', ');
        db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${placeholders})`).run(...Object.values(data));
        inserted++;
      } catch (e) {
        failed++;
        errors.push(e.message);
      }
    }
  })();
  res.json({ code: 200, msg: `Importación completa: ${inserted} con éxito, ${failed} con error`, data: { inserted, failed, errors: errors.slice(0, 10) } });
});

// 统一写错误出口：本路由下写入语句抛出的 SQLITE_CONSTRAINT_* 转 400 + ERR_ 业务码（此前是未捕获的 500）；
// 其它错误交给全局错误处理
router.use((err, req, res, next) => {
  const bad = /^\/[^/]+\/(?:batchDelete|delete)$/.test(req.path) ? deleteError(err) : writeError(err);
  if (!bad) return next(err);
  res.json({ code: 400, msg: bad, data: null });
});

module.exports = router;
