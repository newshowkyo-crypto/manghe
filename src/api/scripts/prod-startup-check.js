#!/usr/bin/env node
/**
 * LOOP-L L54（G-89）：生产启动自检脚本（readiness 单一真相的第三入口薄壳）。
 * 判定逻辑全部在 scripts/readiness-core.js（与 commercial-readiness / preflight-check 同源）；
 * 本脚本只取 env/db → runChecks → 按启动检查形态打印（任一 fail → exit 1；gate 不计 fail——待用户输入）。
 * 运行：node scripts/prod-startup-check.js（需显式 MX_DB_PATH，G-90）
 */
'use strict';
const { getDB } = require('../lib/db');
const core = require('./readiness-core');

function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90（W18：原 './require-db-path' 是坏引用——模块在 scripts/lib/，脚本此前无法直接运行）
  if (String(process.env.NODE_ENV) !== 'production') {
    console.log('=== 非生产模式：未执行生产自检（模拟通道可用；生产环境必须 NODE_ENV=production 且检查全过） ===');
    return;
  }
  const db = getDB();
  const result = core.runChecks({ env: process.env, db });
  for (const c of result.checks) {
    console.log((c.status === 'ok' ? '✔' : c.status === 'gate' ? '◐' : '✘') + ' ' + c.name + (c.reasons.length ? ' → ' + c.reasons.join('; ') : ''));
  }
  console.log(core.summarize(result));
  if (result.summary === 'fail') process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { main };
