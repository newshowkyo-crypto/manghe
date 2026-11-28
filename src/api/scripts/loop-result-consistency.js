#!/usr/bin/env node
/**
 * LOOP-M M04（G-112）：LOOP 逐卡 result 与 FINAL 汇总一致性验证器。
 *   纪律：FINAL 声明「实现遗留为零 / leftovers: []」时，逐卡 L##-result.json 的 leftovers 必须为空——
 *   「归后续卡闭合」的项移入 decisions（附目标卡与闭合证据），未完成外部动作转 external_gate。
 *   双向自测：人为塞遗留 → inconsistent 非空（G-83）。
 * 用法：node scripts/loop-result-consistency.js --dir <result 目录> --final <FINAL.md> [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');

/**
 * @param {{dir: string, finalMd: string}} p
 * @returns {{cards:number, zeroLeftoversClaimed:boolean, nonEmptyLeftovers:number, inconsistent:string[], externalGates:number}}
 */
function verifyLoopResultConsistency({ dir, finalMd }) {
  // M37（G-144）：卡名放宽 [LM]\d+——LOOP-M 逐卡（M##-result.json）复用同一验证器；
  // LOOP-L 语义不变（L##）——不覆盖 LOOP-L 原始证据
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => /^[LM]\d+-result\.json$/.test(f)).sort()
    : [];
  const finalText = fs.existsSync(finalMd) ? fs.readFileSync(finalMd, 'utf8') : '';
  const zeroClaimed = /实现遗留为零|全部 \d+ 张卡 `leftovers: \[\]`|leftovers: \[\]`（实现遗留为零）/.test(finalText);
  const inconsistent = [];
  let nonEmpty = 0;
  let gates = 0;
  for (const f of files) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { inconsistent.push(`${f}: JSON 解析失败`); continue; }
    const lv = Array.isArray(j.leftovers) ? j.leftovers : [];
    gates += Array.isArray(j.external_gate) ? j.external_gate.length : 0;
    if (lv.length) {
      nonEmpty += 1;
      if (zeroClaimed) inconsistent.push(`${f}: 逐卡 leftovers 非空但 FINAL 声明零遗留 → ${lv.join('; ')}`);
    }
  }
  return { cards: files.length, zeroLeftoversClaimed: zeroClaimed, nonEmptyLeftovers: nonEmpty, inconsistent, externalGates: gates };
}

function main() {
  const argv = process.argv.slice(2);
  const get = (k, dflt) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : dflt; };
  const dir = get('--dir', 'E:/海外盲盒/docs/reports/LOOP-L');
  const finalMd = get('--final', path.join(dir, 'FINAL-LOOP-L.md'));
  const r = verifyLoopResultConsistency({ dir, finalMd });
  const line = `[loop-consistency] cards=${r.cards} zeroClaimed=${r.zeroLeftoversClaimed} nonEmptyLeftovers=${r.nonEmptyLeftovers} inconsistent=${r.inconsistent.length} externalGates=${r.externalGates}`;
  if (argv.includes('--json')) console.log(JSON.stringify({ ...r, line }, null, 2));
  else {
    console.log(line);
    for (const s of r.inconsistent) console.log('  ✖ ' + s);
  }
  process.exit(r.inconsistent.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { verifyLoopResultConsistency };
