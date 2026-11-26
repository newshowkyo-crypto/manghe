// LOOP-K N23（G-91）：旧玩法下线守卫的判定纯函数。
// 名单按路径段精确匹配——/gameplay/welfare/* 是本站福利房的子页，不在名单内（不得前缀误伤）。
const LEGACY_GAMEPLAY_SEGS = ['yfs', 'ddp', 'lord', 'luckyBag', 'ring', 'pt', 'ranking', 'welfarePool'];

/** 路径形如 /gameplay/<名字> 或 /gameplay/<名字>/… 且 <名字> 在名单内时返回真 */
export function isLegacyGameplay(path) {
  const p = String(path || '');
  const m = /^\/gameplay\/([^/]+)(\/|$)/.exec(p);
  if (!m) return false;
  return LEGACY_GAMEPLAY_SEGS.includes(m[1]);
}

export default isLegacyGameplay;
