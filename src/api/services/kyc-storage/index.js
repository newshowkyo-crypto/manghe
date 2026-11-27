/**
 * LOOP-L L40：KYC 私有对象存储——短时签名 URL 与访问控制。
 *
 * 既有（LOOP-K N13）：影像写 KYC_PRIVATE_DIR（非公开 /uploads）、文件名随机 24 字节 hex、
 * admin 影像端点权限+审计+路径穿越守卫、submitKyc 类型（JPEG/PNG magic）与大小（≤5MB）校验。
 *
 * 本模块增量：
 *   issueSignedUrl(memberId, ref, { ttlMs }) → { url, exp, sig }——HMAC-SHA256(JWT_SECRET, memberId|ref|exp)
 *   verifySignedUrl(memberId, ref, exp, sig) → { ok, reason }——恒时比对 + 过期检查（缺省 5 分钟）
 * URL 不落库（每次审核读取即时签发）；过期后 403（不泄露存在性——统一 403 而非 404）。
 */
const crypto = require('crypto');

const DEFAULT_TTL_MS = 5 * 60 * 1000;

function secret() {
  // 复用 JWT_SECRET（lib/secret 已在启动期强校验长度/占位符）
  return process.env.JWT_SECRET || '';
}

function hmac(parts) {
  return crypto.createHmac('sha256', secret()).update(parts.join('|')).digest('hex');
}

/** 签发短时 URL 查询参数 */
function issueSignedUrl(memberId, ref, { ttlMs = DEFAULT_TTL_MS, expiresAt } = {}) {
  if (!secret()) throw Object.assign(new Error('ERR_KYC_STORAGE: JWT_SECRET no configurada'), { code: 'ERR_KYC_STORAGE', businessCode: 503 });
  if (!/^[0-9a-f]{48}$/.test(String(ref))) throw Object.assign(new Error('ERR_KYC_STORAGE: referencia inválida'), { code: 'ERR_KYC_STORAGE', businessCode: 422 });
  const exp = Number.isFinite(expiresAt) ? expiresAt : Date.now() + Math.max(1000, ttlMs); // expiresAt 供测试签发已过期 URL（生产不用）
  const sig = hmac([String(memberId), String(ref), String(exp)]);
  return { exp, sig };
}

/** 校验签名与过期（恒时比对）；失败原因区分 expired/invalid——响应统一 403 */
function verifySignedUrl(memberId, ref, exp, sig) {
  if (!secret()) return { ok: false, reason: 'no-secret' };
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || !/^[0-9a-f]{64}$/.test(String(sig || ''))) return { ok: false, reason: 'invalid' };
  if (Date.now() > expNum) return { ok: false, reason: 'expired' };
  const expected = hmac([String(memberId), String(ref), String(expNum)]);
  const a = Buffer.from(expected), b = Buffer.from(String(sig));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'invalid' };
  return { ok: true };
}

module.exports = { issueSignedUrl, verifySignedUrl, DEFAULT_TTL_MS };
