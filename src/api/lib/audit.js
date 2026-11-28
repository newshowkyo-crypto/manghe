/**
 * LOOP-L L52：运营审计日志统一出口（G-87）。
 * 后台资金、估值、文档、banner、配置和重试等动作一律经 logEvent() 落 admin_audit_log：
 *   actor（admin_id/username）、action、target（resource/resource_id）、before/after（details JSON）、
 *   request_id（X-Request-Id 透传，重复不拒——审计只追加）。
 * 脱敏：SENSITIVE_KEYS 命中的键值替换为 [REDACTED]（口令/令牌/密钥/卡号类）。
 * 长字段截断（details ≤2000 字符，与既有 writeAudit 同限）。
 * 审计表不可经通用 CRUD 删除（EXCLUDED_TABLES 固化；L48 (e1) 断言），90 天滚动清理走 data_clean 专用动作。
 */
const SENSITIVE_KEYS = ['password', 'new_password', 'old_password', 'password_hash', 'token', 'access_token',
  'secret', 'api_key', 'apikey', 'authorization', 'clabe', 'pin', 'cvv'];

// L71（G-101）：形状脱敏——键名未命中但值像 PII 的也遮盖：
//   手机号（恰 10 位数字）、CLABE（恰 18 位数字）、JWT（eyJ 三段）、证件号（3-4 字母+5-8 数字）
const SHAPE_RES = [
  /^\d{10}$/,                    // MX 手机号（5512345678）
  /^\d{18}$/,                    // CLABE
  /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, // JWT
  /^[A-Z]{3,4}\d{5,8}$/,         // 证件号（GABC123456 / INE 形）
];

function shapeSensitive(v) {
  if (typeof v !== 'string') return false;
  return SHAPE_RES.some((re) => re.test(v));
}

// 递归脱敏：敏感键 → [REDACTED]；键名未命中但值形状像 PII → [REDACTED]（不改变形状；数组逐项处理）
function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.includes(String(k).toLowerCase())) out[k] = '[REDACTED]';
      else out[k] = redact(v);
    }
    return out;
  }
  if (shapeSensitive(value)) return '[REDACTED]';
  return value;
}

/**
 * 统一审计事件
 * @param db SQLite
 * @param ev {req?, admin?, action, resource, resourceId?, before?, after?, details?}
 */
function logEvent(db, ev) {
  const req = ev.req || null;
  const admin = ev.admin || (req && req.admin) || null;
  const payload = {};
  if (ev.before !== undefined) payload.before = redact(ev.before);
  if (ev.after !== undefined) payload.after = redact(ev.after);
  if (ev.details !== undefined) payload.details = redact(ev.details);
  const requestId = req && (req.headers['x-request-id'] || req.headers['X-Request-Id']);
  if (requestId) payload.request_id = String(requestId).slice(0, 100);
  db.prepare(`INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details, ip, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      admin ? admin.id : null,
      admin ? admin.username : 'anonymous',
      String(ev.action || 'unknown'),
      ev.resource || null,
      ev.resourceId !== undefined && ev.resourceId !== null ? String(ev.resourceId) : null,
      JSON.stringify(payload).slice(0, 2000),
      req ? (req.ip || (req.connection && req.connection.remoteAddress) || null) : null,
      req && req.headers['user-agent'] ? String(req.headers['user-agent']).slice(0, 500) : null,
    );
}

module.exports = { logEvent, redact, SENSITIVE_KEYS };
