#!/usr/bin/env node
/**
 * LOOP-N N21：gate 证据 schema——脱敏、可审计的 sandbox/cert/legal/AML 证据格式。
 *   每份证据：{ gate, kind, provider, at(ISO), operator, refs[], evidence_hash, rollback_ref }
 *   - kind 白名单：sandbox | cert | legal | aml | payout-plan
 *   - refs：provider id / 单号 / 截图路径（脱敏：不含 secret、完整 PII；CLABE/卡号只留尾 4）
 *   - evidence_hash：对 refs 文件内容 sha256（空文件/手写 true 不收）
 *   - 校验失败逐条点名（exit 1）；不存 secret 与完整 PII（形状脱敏断言）
 * 用法：node scripts/validate-gate-evidence.cjs --file <evidence.json> [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KINDS = ['sandbox', 'cert', 'legal', 'aml', 'payout-plan'];
const GATE_IDS = /^G[1-9]$/;
const SECRET_SHAPES = [
  { name: 'secret-ish value', re: /(secret|token|api[_-]?key|password|auth[_-]?token)\s*[:=]\s*["']?[A-Za-z0-9+/=_-]{16,}/i },
  { name: 'full CLABE (18 digits)', re: /\b\d{18}\b/ },
  { name: 'full card number (13-19 digits)', re: /\b\d{13,19}\b/ },
];

function redactTail4(label, v) {
  const s = String(v || '');
  return s.length <= 4 ? label : `${label}****${s.slice(-4)}`;
}

/** 校验一份证据对象：返回 issues 数组（空=合法） */
function validateEvidence(ev, { requireFilesExist = true } = {}) {
  const issues = [];
  if (!ev || typeof ev !== 'object') return ['evidence 不是对象'];
  if (!GATE_IDS.test(String(ev.gate || ''))) issues.push(`gate 字段非法: ${JSON.stringify(ev.gate)}（须 G1-G9）`);
  if (!KINDS.includes(ev.kind)) issues.push(`kind 白名单外: ${JSON.stringify(ev.kind)}（${KINDS.join('/')}）`);
  if (!ev.provider || String(ev.provider).trim().length < 2) issues.push('provider 缺失（如 dlocal/skydropx/CA 颁发方）');
  if (!ev.at || isNaN(Date.parse(ev.at))) issues.push(`at 非 ISO 时间: ${JSON.stringify(ev.at)}`);
  if (!ev.operator || String(ev.operator).trim().length < 2) issues.push('operator 缺失（执行者标识）');
  if (!Array.isArray(ev.refs) || ev.refs.length === 0) issues.push('refs 空（至少一个 provider id/单号/文件路径）');
  else {
    for (const r of ev.refs) {
      const s = typeof r === 'string' ? r : JSON.stringify(r);
      if (String(s).trim().length < 3) issues.push('refs 项过短（无审计价值）');
    }
  }
  if (!ev.rollback_ref || String(ev.rollback_ref).trim().length < 3) issues.push('rollback_ref 缺失（对应闸门 rollback 方案的引用）');
  // 证据哈希：文件内容 sha256（空文件/手写 true 不收）；refs 里的本地文件须存在且非空
  if (ev.evidence_hash) {
    if (!/^[0-9a-f]{64}$/i.test(String(ev.evidence_hash))) issues.push('evidence_hash 非 sha256 hex');
  } else {
    issues.push('evidence_hash 缺失（对证据文件内容 sha256——空文件/手写 true 不收）');
  }
  if (requireFilesExist && Array.isArray(ev.files)) {
    for (const f of ev.files) {
      try {
        const st = fs.statSync(f);
        if (st.size === 0) issues.push('证据文件为空: ' + f);
        else {
          const content = fs.readFileSync(f);
          const h = crypto.createHash('sha256').update(content).digest('hex');
          if (ev.evidence_hash && h !== String(ev.evidence_hash).toLowerCase()) issues.push('evidence_hash 与文件内容不匹配: ' + f);
          // O16：脱敏扫描扩到 files 内容——只扫对象自身文本会漏「secret 在证据文件里」的入库路径
          // （hash 只保证内容没被换，不保证内容已脱敏——两件事分别断言）
          const text = content.toString('utf8');
          for (const { name, re } of SECRET_SHAPES) {
            if (re.test(text)) issues.push(`证据文件疑似未脱敏 ${name}: ${path.basename(f)}——文件只收 provider id/单号/尾 4 形态`);
          }
        }
      } catch { issues.push('证据文件不存在: ' + f); }
    }
  }
  // 脱敏断言：证据文本不得含 secret 形状/完整 PII
  const text = JSON.stringify(ev);
  for (const { name, re } of SECRET_SHAPES) {
    if (re.test(text)) issues.push(`疑似未脱敏 ${name}——证据只收 provider id/单号/尾 4 形态`);
  }
  return issues;
}

function main() {
  const argv = process.argv.slice(2);
  const get = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const file = get('--file');
  if (!file) { console.error('[gate-evidence] 需要 --file <evidence.json>'); process.exit(2); }
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('[gate-evidence] JSON 解析失败: ' + e.message); process.exit(1); }
  const list = Array.isArray(parsed) ? parsed : (parsed.evidences || [parsed]);
  const allIssues = [];
  for (let i = 0; i < list.length; i++) {
    const issues = validateEvidence(list[i], { requireFilesExist: !argv.includes('--no-files') });
    for (const s of issues) allIssues.push(`#${i + 1} ${s}`);
  }
  for (const s of allIssues) console.log('  ✖ ' + s);
  console.log(`[gate-evidence] ${list.length} 份证据: ${allIssues.length ? 'FAIL' : 'VALID'}（kind 白名单/脱敏形状/hash 绑定/rollback 引用）`);
  if (argv.includes('--json')) console.log(JSON.stringify({ count: list.length, issues: allIssues, ok: allIssues.length === 0 }, null, 2));
  process.exit(allIssues.length ? 1 : 0);
}

module.exports = { validateEvidence, KINDS, redactTail4 };
if (require.main === module) main();
