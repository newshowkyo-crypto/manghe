/**
 * 密钥解析模块
 *
 * R22-P0-03 修复：
 * 原实现在 routes/login.js、routes/auth.js、routes/admin.js 中各自写
 * `process.env.JWT_SECRET || 'default-secret-change-this'`。
 * 中间件 auth.js 虽有启动期 process.exit(1) 强校验，但路由模块绕过它，
 * 一旦 .env 缺失即静默使用公开已知密钥 → 可自签 token 冒充任意会员/管理员。
 *
 * 本模块统一口径：未配置直接抛错，绝不回退到硬编码默认值。
 * 允许通过显式传入 secret 覆盖（供测试使用），但环境变量缺失时依然拒绝。
 */

function resolveJwtSecret(explicit) {
  const value = explicit || process.env.JWT_SECRET;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('[FATAL] JWT_SECRET 环境变量未配置，服务拒绝启动');
  }
  const trimmed = value.trim();
  // 拒绝明显未改写的占位符，防止部署时照抄模板上线
  const weak = [
    'your-jwt-secret-here',
    'your-secret-key-change-this',
    'default-secret-change-this',
    'change-this',
    'changeme',
  ];
  if (weak.includes(trimmed)) {
    throw new Error('[FATAL] JWT_SECRET 仍是模板占位符，请在 .env 中配置真实密钥');
  }
  if (trimmed.length < 16) {
    throw new Error('[FATAL] JWT_SECRET 长度不足 16 位，过短的密钥易被暴力破解');
  }
  return trimmed;
}

module.exports = { resolveJwtSecret };
