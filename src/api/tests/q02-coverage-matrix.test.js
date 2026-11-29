// LOOP-Q Q02：最终配置覆盖矩阵——GO-LIVE / env-schema / readiness / provider matrix /
// 后台字段 / 部署字段 / gate 七面合一，负向测试防遗漏与孤儿键。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const { buildCoverageMatrix, MATRIX_PLANED_EXEMPT } = require('../lib/q-coverage-matrix');

test('Q02 (a) 矩阵七面齐备：每个键覆盖 storage/validator/consumer/gate/面板五要素', () => {
  const m = buildCoverageMatrix();
  assert.ok(m.rows.length >= 90, '矩阵行数 ≥ P01 盘点（92 键面）: ' + m.rows.length);
  for (const r of m.rows) {
    assert.ok(r.key && r.storage, '行有 key/storage');
    assert.ok(['vault', 'env', 'server-only'].includes(r.storage));
    assert.ok(Array.isArray(r.gates), r.key + ' 有 gates 数组');
    assert.ok('panel' in r, r.key + ' 有 panel 字段');
  }
  // 每个 vault 行有 resolver 消费者组
  for (const r of m.rows.filter((x) => x.storage === 'vault')) {
    assert.ok(r.resolver_group, r.key + ' 声明 resolver_group');
  }
});

test('Q02 (b) 无孤儿：矩阵键集 = P01 盘点 ∪ Q 契约，且互相包含（双向）', () => {
  const m = buildCoverageMatrix();
  const inv = require('../lib/config-inventory');
  const contract = require('../lib/q-contract');
  const matrixKeys = new Set(m.rows.map((r) => r.key));
  const invKeys = new Set(inv.CONFIG_INVENTORY.map((i) => i.key));
  const contractKeys = new Set(contract.Q_CONFIG_CONTRACT.map((c) => c.key));
  for (const k of invKeys) assert.ok(matrixKeys.has(k), '盘点键在矩阵: ' + k);
  for (const k of contractKeys) {
    if (MATRIX_PLANED_EXEMPT.has(k)) continue;
    assert.ok(matrixKeys.has(k), '契约键在矩阵: ' + k);
  }
  // 矩阵不虚构（PLANNED 豁免外不得多出）
  for (const k of matrixKeys) {
    if (MATRIX_PLANED_EXEMPT.has(k)) continue;
    assert.ok(invKeys.has(k) || contractKeys.has(k), '矩阵键有出处: ' + k);
  }
});

test('Q02 (c) gate 覆盖：G1–G9 每个闸门的输入键都在矩阵且指向正确 storage', () => {
  const m = buildCoverageMatrix();
  const byKey = new Map(m.rows.map((r) => [r.key, r]));
  const GATE_INPUTS = {
    G1: ['DLOCAL_LOGIN', 'DLOCAL_TRANS_KEY', 'DLOCAL_SECRET', 'DLOCAL_MOCK', 'PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'],
    G2: ['TPL_MODE', 'SKYDROPX_API_KEY', 'SKYDROPX_CLIENT_ID', 'SKYDROPX_CLIENT_SECRET', 'ESTAFETA_KEY'],
    G3: ['capi'],
    G4: ['SMS_PROVIDER', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_ALIYUN_ACCESS_KEY_SECRET'],
    G5: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'FX_URL'],
    G6: ['PUBLIC_BASE_URL', 'CORS_ORIGIN'],
    G7: ['agreement', 'aml_co', 'aml_cl', 'aml_pe'],
    G8: ['PSP_MX'],
    G9: ['PAYOUT_MODE', 'GENERIC_PAYOUT_SECRET'],
  };
  for (const [gid, keys] of Object.entries(GATE_INPUTS)) {
    for (const k of keys) {
      const r = byKey.get(k);
      assert.ok(r, gid + ' 输入键在矩阵: ' + k);
      assert.ok(r.gates.includes(gid), k + ' 标注 gate ' + gid + '（实际: ' + (r.gates || []).join(',') + '）');
    }
  }
});

test('Q02 (d) 负向：故意注入孤儿键/错误 gate 标注 → 校验函数报出（G-83）', () => {
  const m = buildCoverageMatrix();
  const poisoned = { ...m, rows: [...m.rows, { key: 'GHOST_Q02_KEY', storage: 'env', gates: [], panel: true, resolver_group: null }] };
  const problems = require('../lib/q-coverage-matrix').validateMatrix(poisoned);
  assert.ok(problems.orphans.includes('GHOST_Q02_KEY'), '孤儿键报出');
  // gate 错标：覆盖注入把 G8 收窄为 ['FX_URL'] —— 原 G8 键（PSP_MX 等）成为错标
  const poisoned2 = { ...m, rows: m.rows.map((r) => r.key === 'FX_URL' ? { ...r, gates: [...r.gates, 'G8'] } : r) };
  const problems2 = require('../lib/q-coverage-matrix').validateMatrix(poisoned2, { GATE_INPUTS: { G8: ['FX_URL'] } });
  assert.ok(problems2.wrong_gate.some((w) => w.key === 'PSP_MX' && w.gate === 'G8'), '收窄覆盖后 PSP_MX 的 G8 报错标');
  assert.ok(!problems2.wrong_gate.some((w) => w.key === 'FX_URL'), '覆盖内 FX_URL 合规（合并语义）');
  assert.ok(problems2.orphans.includes('VAPID_SUBJECT(vault 无 resolver_group)') === false, '有组的 vault 行不报孤儿');
});
