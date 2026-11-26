/**
 * 会员鉴权中间件
 *
 * 批次 A：R2-P1-07 修复
 * - 验证 JWT 签名
 * - 验证会员实时状态（禁用即时生效）
 * - 区分会员和管理员会话
 */
const jwt = require('jsonwebtoken');
const { getDB } = require('../lib/db');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('[FATAL] JWT_SECRET 环境变量未配置，服务无法启动');
  process.exit(1);
}

module.exports = function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ code: 401, msg: 'Tu sesión ha expirado. Inicia sesión de nuevo.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // 会员 token 不应有 admin 角色
    if (decoded.role && decoded.role !== 'member') {
      return res.status(403).json({ code: 403, msg: 'Inicia sesión con tu cuenta de usuario.' });
    }

    // 实时查询会员状态
    const db = getDB();
    const member = db.prepare('SELECT id, status, password, self_excluded_at, self_excluded_until FROM member WHERE id = ?').get(decoded.id);
    if (!member) {
      return res.status(401).json({ code: 401, msg: 'La cuenta no existe.' });
    }
    if (member.status !== 1) {
      return res.status(403).json({ code: 403, msg: 'La cuenta está desactivada.' });
    }
    // LOOP-K N24（G-55）：自助排除生效中 → 令牌立即失效（充值下单/开盒/出金/回购/发货等入口一处覆盖）
    if (require('../lib/self-exclusion').isSelfExcluded(member)) {
      return res.status(403).json({ code: 403, msg: require('../lib/self-exclusion').selfExclusionMsg(member) });
    }
    if(!require('../lib/session-state').valid('member',member,JWT_SECRET,decoded.auth_state)) {
      return res.status(401).json({code:401,msg:'Tu sesión ha expirado. Inicia sesión de nuevo.'});
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, msg: 'Token no válido o expirado.' });
  }
};
