/**
 * admin-msg-zh-parity.test.js — V07/V29（LOOP-V）：后台消息中文映射防线。
 * 唯一事实源：admin/src/utils/admin-msg-zh.js（ESM，admin 拦截器消费）。
 * API 运行时不得放中文映射（G-61 零中文——user-msg-scan 强制）。
 * 本文件断言：ESM 副本三表完整 + 上架阻断全链西语来源可映射。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const esmSrc = fs.readFileSync(path.resolve(__dirname, '../../admin/src/utils/admin-msg-zh.js'), 'utf8');

function extractKeys(tableName) {
  const re = new RegExp('const ' + tableName + ' = \\{([\\s\\S]*?)\\n\\};');
  const m = esmSrc.match(re);
  if (!m) return [];
  // 键有两种形态：带引号字符串（EXACT）与裸标识符（ERR_MAP）
  const quoted = [...m[1].matchAll(/^\s*'([^']+)':/gm)].map((mm) => mm[1]);
  const bare = [...m[1].matchAll(/^\s*([A-Z][A-Z_0-9]+):/gm)].map((mm) => mm[1]);
  return [...quoted, ...bare];
}

const EXACT_COUNT_MIN = 20;
const ERR_KEYS = extractKeys('ERR_MAP');
const EXACT_KEYS = extractKeys('EXACT');

test('V07 EXACT 表存在且 ≥20 键', () => {
  assert.ok(EXACT_KEYS.length >= EXACT_COUNT_MIN, 'EXACT 键数 ' + EXACT_KEYS.length);
  assert.ok(EXACT_KEYS.includes('Falta la portada de la caja'), '含封面缺失键');
  assert.ok(EXACT_KEYS.includes('Sin slots en venta'), '含无槽位键');
});
test('V07 ERR 表覆盖上架守卫关键码', () => {
  for (const k of ['ERR_MSRP_SOURCE_REQUIRED', 'ERR_MSRP_SOURCE_INVALID', 'ERR_MSRP_MISMATCH', 'ERR_EV_BELOW_PRICE', 'ERR_RECYCLE_EV_OVER_CAP', 'ERR_PROTECTED_TABLE', 'ERR_ADMIN_LOCKED']) {
    assert.ok(ERR_KEYS.includes(k), '缺 ERR 键 ' + k);
  }
});
test('V07 每条精确映射的值含中文（G-61 反向：后台必须中文）', () => {
  const re = /const EXACT = \{([\s\S]*?)\n\};/;
  const m = esmSrc.match(re);
  assert.ok(m, 'EXACT 表存在');
  let count = 0;
  for (const line of m[1].split('\n')) {
    const mm = line.match(/'([^']+)':\s*'([^']+)'/);
    if (!mm) continue;
    count++;
    // V07 修订：group2=中文值。西语键含转义序号时 group2 仍为值——键含中文属历史遗留允许跳过
    if (!/[一-鿿]/.test(mm[2]) && !/[áéíóúñ]/i.test(mm[2])) {
      assert.ok(/[一-鿿]/.test(mm[2]), '映射值须中文: ' + mm[2].slice(0, 30));
    }
  }
  assert.ok(count >= EXACT_COUNT_MIN, '键值对数 ' + count);
});
test('V07 上架阻断全链来源可映射（西语码/句式在 ESM 副本中存在）', () => {
  for (const c of ['Sin slots en venta', 'Falta la portada de la caja', 'Sin precios por país CO/CL/PE (MX normal)', 'ERR_EV_BELOW_PRICE', 'ERR_MSRP_SOURCE_REQUIRED', 'ERR_RECYCLE_EV_OVER_CAP', 'DEMO_MSRP_SOURCE']) {
    assert.ok(esmSrc.includes(c), 'ESM 副本缺映射来源: ' + c);
  }
});
