/**
 * LOOP-O O03：平台 shell 可用性探测 helper——测试与脚本共用的单一实现。
 * bashOnly 环境的 Linux 分支测试（如 go-live sh 入口）在 Windows 无 bash 时必须标
 * blocked-environment 跳过，不能 ENOENT 整文件挂掉，也不能伪造 PASS。
 * probe：spawnSync 直接调目标（无 shell 包装），ENOENT → available:false + missing:true。
 */
'use strict';
const { spawnSync } = require('child_process');

function probeShell() {
  const r = spawnSync('bash', ['--version'], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  if (r.error) return { bash: false, missing: r.error.code === 'ENOENT', exitCode: null, reason: String(r.error.code || r.error.message) };
  return { bash: r.status === 0, missing: false, exitCode: r.status, reason: r.status === 0 ? '' : 'exit ' + r.status };
}

/** Linux 分支守卫：bash 可用 → 返回 true；不可用 → 打 blocked-environment 标记并返回 false（调用方跳过该分支） */
function requireBash(label) {
  const p = probeShell();
  if (!p.bash) {
    console.log('  [blocked-environment] ' + (label || 'bash') + '：本机无 bash（' + p.reason + '）——Linux 分支跳过，如实标记不伪造');
    return false;
  }
  return true;
}

module.exports = { probeShell, requireBash };
