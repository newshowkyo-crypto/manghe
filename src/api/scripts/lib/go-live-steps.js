/**
 * LOOP-N N07：GO-LIVE dry-run 步骤与闸门的单一事实源。
 * go-live-dry-run.sh（bash）与 go-live-dry-run.ps1（PowerShell）都消费本模块——
 * 两套入口只实现「如何检查与输出」，步骤清单/闸门清单不再各自漂移。
 * 形状：STEPS = [{ n, desc, kind, target }]（kind: 'command' | 'file' | 'node-inputs'）
 *       GATES = [{ id, desc }]
 */
'use strict';
const path = require('path');

const STEPS = [
  { n: 1, desc: '清洁检出存在（git 树）', kind: 'command', target: 'git' },
  { n: 2, desc: '依赖安装清单（package-lock）', kind: 'file', target: 'src/api/package-lock.json' },
  { n: 3, desc: '依赖安装命令（npm ci 可用）', kind: 'command', target: 'npm' },
  { n: 4, desc: '迁移台账工具（init-mx-db.js）', kind: 'file', target: 'src/api/scripts/init-mx-db.js' },
  { n: 5, desc: '备份工具（backup-db.js）', kind: 'file', target: 'src/api/scripts/backup-db.js' },
  { n: 6, desc: '恢复工具（restore.js）', kind: 'file', target: 'src/api/scripts/restore.js' },
  { n: 7, desc: 'readiness 单源（readiness-core）', kind: 'file', target: 'src/api/scripts/readiness-core.js' },
  { n: 8, desc: 'H5 构建命令（vite build）', kind: 'file', target: 'src/h5/package.json' },
  { n: 9, desc: 'Admin 构建命令（vite build）', kind: 'file', target: 'src/admin/package.json' },
  { n: 10, desc: 'nginx 拓扑（nginx-mx.conf）', kind: 'file', target: 'deploy/nginx-mx.conf' },
  { n: 11, desc: 'Docker 镜像定义', kind: 'file', target: 'Dockerfile' },
  { n: 12, desc: 'compose 编排', kind: 'file', target: 'docker-compose.yml' },
  { n: 13, desc: '监控告警模板', kind: 'file', target: 'deploy/monitoring/alerts.yml' },
  { n: 14, desc: '运营手册（RUNBOOK）', kind: 'file', target: 'RUNBOOK.md', root: 'docs' }, // docs 仓库（base 旁）——旧脚本 ../docs/RUNBOOK.md 语义
  { n: 15, desc: '外部输入校验实跑（pending 不算代码缺口）', kind: 'node-inputs', target: 'src/api/scripts/validate-go-live-inputs.js' },
];

const GATES = [
  { id: 'G1', desc: 'dLocal 真实凭证（DLOCAL_* 四件套 + DLOCAL_MOCK=off）' },
  { id: 'G2', desc: 'Skydropx/Estafeta 真实凭证（3PL）' },
  { id: 'G3', desc: 'Meta/TikTok CAPI token + 真实回传' },
  { id: 'G4', desc: 'SMS provider 凭证（aliyun/twilio）' },
  { id: 'G5', desc: '推送 VAPID 密钥对 + FX_URL 真实源' },
  { id: 'G6', desc: '生产域名 + TLS 证书 + CORS_ORIGIN/PUBLIC_BASE_URL' },
  { id: 'G7', desc: '法务确认（legal_status 翻转）+ AML 阈值合规复核（provisional=false）' },
  { id: 'G8', desc: '真实小额支付联调（依赖 G1；≤200 MXN 计划见 external-gate-report --dry-run）' },
  { id: 'G9', desc: '真实出金联调（PAYOUT_MODE=real 三件套 + payout sandbox 实测；≤200 MXN 计划见 external-gate-report --dry-run）' },
];

/** 解析 base 根：入口脚本在 <base>/src/api/scripts/ 下，向上三层；--base/--Base 参数优先。
 *  docsRoot 覆盖：--docs 参数（N09——克隆目录名可带空格/任意名，base 与 docs 不必同名兄弟目录） */
function resolveBase(entryDir, override) {
  if (override) return path.resolve(override);
  return path.resolve(entryDir, '..', '..', '..');
}

/** 解析步骤目标绝对路径：root='docs' → <docsRoot>/<target>（docsRoot=--docs 覆盖，缺省 <base>/../docs）；
 *  缺省 <base>/<target> */
function resolveTarget(baseRoot, step, docsRootOverride) {
  if (step.root === 'docs') {
    const docsRoot = docsRootOverride ? path.resolve(docsRootOverride) : path.join(path.resolve(baseRoot, '..'), 'docs');
    return path.join(docsRoot, step.target);
  }
  return path.join(baseRoot, ...(step.target.split('/')));
}

module.exports = { STEPS, GATES, resolveBase, resolveTarget };
