// LOOP-K N24（G-55）：自助排除——「是否生效中」的共用判断与时钟注入点。
// 有期限的排除在截止时间之后自动放行（判断处比较时间，不靠定时任务）；永久排除不自动恢复。
// member.status（后台封禁）与本判断互不影响：封禁照走 status 分支，排除走这里。

let clockOverride = null; // 测试注入：null=用真实时间；传 () => Date 或固定时刻

function now() {
  if (clockOverride) return clockOverride();
  // 环境变量注入（支架测试用：require 缓存重建后 override 丢失，env 始终可达）
  if (process.env.SELF_EXCLUSION_NOW) return Number(process.env.SELF_EXCLUSION_NOW);
  return Date.now();
}

/** 测试注入时钟：setSelfExclusionClock(() => ts) ；恢复传 null */
function setSelfExclusionClock(fn) {
  clockOverride = fn;
}

/** 会员行（含 self_excluded_at/self_excluded_until）→ 是否处于生效中的排除 */
function isSelfExcluded(member) {
  if (!member) return false;
  if (!member.self_excluded_at) return false;
  if (!member.self_excluded_until) return true; // 永久
  return new Date(member.self_excluded_until).getTime() > now(); // 有期限：到期自动放行
}

/** 面向用户的西语提示（msg 形态 G-61）：带截止日期；永久用申诉文案 */
function selfExclusionMsg(member) {
  const d = String(member && member.self_excluded_until || '');
  if (d) {
    return `ERR_SELF_EXCLUDED: Tu cuenta está en exclusión voluntaria hasta el ${d.slice(0, 10)}.`;
  }
  return 'ERR_SELF_EXCLUDED: Tu cuenta está en exclusión voluntaria de forma permanente. Para apelar, contacta al soporte.';
}

module.exports = { isSelfExcluded, selfExclusionMsg, setSelfExclusionClock, now };
