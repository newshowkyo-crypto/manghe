/**
 * 安全工具模块
 *
 * P2-06: 安全加固
 * - 错误脱敏
 * - 富文本净化（XSS 防护）
 * - 安全响应头
 * - 速率限制
 */

const crypto = require('crypto');

/**
 * 生成安全的 JWT secret
 * @returns {string} 64字节随机 hex
 */
function generateSecret() {
  return crypto.randomBytes(64).toString('hex');
}

/**
 * 错误脱敏：生产环境不暴露内部错误细节
 * @param {Error} err - 错误对象
 * @param {boolean} isProd - 是否生产环境
 * @returns {string} 安全的错误消息
 */
// 业务错误的权威中文提示。只有命中白名单的错误才把 message 回传给客户端。
const SAFE_BUSINESS_MESSAGES = Object.freeze({
  'INSUFFICIENT_BALANCE': '余额不足',
  'NO_ACTIVE_VERSION': '该盲盒暂无有效概率版本',
  'NO_VALID_LEVEL': '概率配置异常',
  'NO_VALID_PRIZE': '概率配置异常',
  'CURRENCY_CHANGED': '币种已变更，请重新下单',
  'REQUEST_CONFLICT': '请求已存在但内容不同',
  'INVALID_CURRENCY_DECIMALS': '币种小数位配置无效',
  'INVALID_EXCHANGE_RATE': '汇率无效',
});

// SQLite/驱动层错误绝不回传原文（会泄露表名、列名、约束名、SQL 片段）。
// 统一替换为通用提示，原始信息只写服务端日志。
function sanitizeError(err, isProd = false) {
  if (!err) return 'Unknown error';

  const raw = typeof err.message === 'string' ? err.message : String(err);

  // 业务错误：白名单命中才透出，且用固定文案而非原始 message
  if (SAFE_BUSINESS_MESSAGES[raw]) return SAFE_BUSINESS_MESSAGES[raw];

  // 其余一律视为内部错误
  return '服务器内部错误';
}

/**
 * 判断一个错误是否是可直接透出 message 的已知业务错误。
 * 供路由级 catch 复用，避免各处重复写 if/else。
 */
function isSafeBusinessError(err) {
  return !!err && Object.prototype.hasOwnProperty.call(SAFE_BUSINESS_MESSAGES, err.message);
}

/**
 * 路由级 catch 的统一出口：只透出白名单错误，其余返回通用提示。
 * 返回可直接 res.json 的 body。
 */
function errorBody(err, fallbackCode = 500) {
  const code = (err && (err.businessCode || err.status)) || fallbackCode;
  return { code, msg: sanitizeError(err), data: null };
}

/**
 * 富文本净化（XSS 防护）
 * 转义 HTML 特殊字符
 * @param {string} text - 原始文本
 * @returns {string} 净化后的文本
 */
function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '/': '&#x2F;',
    '`': '&#x60;',
    '=': '&#x3D;',
  };
  return text.replace(/[&<>"'`=/]/g, (char) => map[char]);
}

/**
 * 深度净化对象中的所有字符串字段
 * @param {object} obj - 输入对象
 * @returns {object} 净化后的对象
 */
function sanitizeObject(obj) {
  if (typeof obj === 'string') return escapeHtml(obj);
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(item => sanitizeObject(item));
  
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    result[key] = sanitizeObject(value);
  }
  return result;
}

/**
 * 设置安全响应头
 * @param {object} res - Express response 对象
 */
function setSecurityHeaders(res) {
  // 防止 MIME 类型嗅探
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // 防止点击劫持
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  // XSS 防护（现代浏览器）
  res.setHeader('X-XSS-Protection', '1; mode=block');
  // 强制 HTTPS（生产环境）
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // 内容安全策略
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'");
  // 引用策略
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // 权限策略
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

/**
 * 简单内存速率限制器
 * @param {number} windowMs - 时间窗口（毫秒）
 * @param {number} maxRequests - 最大请求数
 */
function createRateLimiter(windowMs = 60000, maxRequests = 100) {
  const clients = new Map();

  // 定期清理过期记录
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of clients.entries()) {
      if (now - record.start > windowMs) {
        clients.delete(key);
      }
    }
  }, windowMs);

  return (req, res, next) => {
    const key = req.ip || req.connection.remoteAddress;
    const now = Date.now();

    if (!clients.has(key)) {
      clients.set(key, { start: now, count: 0 });
    }

    const record = clients.get(key);
    if (now - record.start > windowMs) {
      record.start = now;
      record.count = 0;
    }

    record.count++;

    if (record.count > maxRequests) {
      return res.status(429).json({
        code: 429,
        msg: '请求过于频繁，请稍后再试'
      });
    }

    next();
  };
}

/**
 * 登录专用速率限制器（更严格）
 * @param {number} windowMs - 时间窗口（毫秒）
 * @param {number} maxAttempts - 最大尝试次数
 */
function createLoginRateLimiter(windowMs = 900000, maxAttempts = 5) {
  const attempts = new Map();
  const timer=setInterval(()=>{const now=Date.now();for(const [key,record] of attempts)if(now-record.start>windowMs && record.inflight===0)attempts.delete(key);},windowMs);
  timer.unref();
  function record(key){let value=attempts.get(key);if(!value || Date.now()-value.start>windowMs){value={start:Date.now(),failures:0,inflight:0};attempts.set(key,value);}return value;}
  return (req,res,next)=>{
    const ip=req.ip || req.connection.remoteAddress;
    const account=String(req.body?.mobile ?? req.body?.account ?? req.body?.username ?? req.body?.email ?? '').trim().toLowerCase();
    const accountKey=crypto.createHash('sha256').update(account).digest('hex');
    const accountRecord=record('account:'+accountKey),ipRecord=record('ip:'+ip);
    if(accountRecord.failures+accountRecord.inflight>=maxAttempts || ipRecord.failures+ipRecord.inflight>=maxAttempts*20){
      return res.status(429).json({code:429,msg:'登录尝试次数过多，请15分钟后再试'});
    }
    accountRecord.inflight++;ipRecord.inflight++;
    let businessCode;
    const original=res.json;
    res.json=function(body){businessCode=body?.code;res.json=original;return original.call(this,body);};
    res.once('finish',()=>{
      accountRecord.inflight--;ipRecord.inflight--;
      const success=res.statusCode<400 && [1,200].includes(businessCode);
      if(success)accountRecord.failures=0;
      else{accountRecord.failures++;ipRecord.failures++;}
    });
    req.loginAttempts=accountRecord.failures+accountRecord.inflight;next();
  };
}

module.exports = {
  generateSecret,
  sanitizeError,
  isSafeBusinessError,
  errorBody,
  escapeHtml,
  sanitizeObject,
  setSecurityHeaders,
  createRateLimiter,
  createLoginRateLimiter,
};
