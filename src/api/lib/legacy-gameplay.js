// LOOP-K N23（G-91）：旧玩法后端接口的开关判断——每次请求实时读取环境变量，可注入覆盖（测试用）。
// V6_LEGACY_GAMEPLAY === 'on' 时旧玩法接口恢复；缺省（关闭）时按 G-02(b) 410。
// 恒 410 的例外（旧开盒/排队/锁箱/解锁/爬塔挑战）不经过本文件。

let override = null; // 测试注入点：null=读环境变量

function isLegacyGameplayOn() {
  if (override !== null) return override === 'on';
  return process.env.V6_LEGACY_GAMEPLAY === 'on';
}

/** 旧玩法接口的守卫中间件：关闭时 410（feature-retired 既有写法），打开时放行 next() */
function legacyGameplayGuard(req, res, next) {
  if (!isLegacyGameplayOn()) {
    return require('./feature-retired').featureRetired(req, res);
  }
  next();
}

/** 测试注入：setLegacyGameplayOverride('on'|'off'|null) */
function setLegacyGameplayOverride(v) {
  override = v;
}

module.exports = { isLegacyGameplayOn, legacyGameplayGuard, setLegacyGameplayOverride };
