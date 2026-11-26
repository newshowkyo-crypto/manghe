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
    return res.status(401).json({ code: 401, msg: '未登录' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // 会员 token 不应有 admin 角色
    if (decoded.role && decoded.role !== 'member') {
      return res.status(403).json({ code: 403, msg: '请使用会员账号登录' });
    }

    // 实时查询会员状态
    const db = getDB();
    const member = db.prepare('SELECT id, status, password, self_excluded_at, self_excluded_until FROM member WHERE id = ?').get(decoded.id);
    if (!member) {
      return res.status(401).json({ code: 401, msg: '账号不存在' });
    }
    if (member.status !== 1) {
      return res.status(403).json({ code: 403, msg: '账号已被禁用' });
    }
    // LOOP-K N24（G-55）：自助排除生效中 → 令牌立即失效（充值下单/开盒/出金/回购/发货等入口一处覆盖）
    if (require('../lib/self-exclusion').isSelfExcluded(member)) {
      return res.status(403).json({ code: 403, msg: require('../lib/self-exclusion').selfExclusionMsg(member) });
    }
    if(!require('../lib/session-state').valid('member',member,JWT_SECRET,decoded.auth_state)) {
      return res.status(401).json({code:401,msg:'登录状态已失效，请重新登录'});
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, msg: 'Token无效或已过期' });
  }
};
