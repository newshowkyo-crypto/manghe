/**
 * sync-shared-currency.js — V13（LOOP-V）：把 API 侧共享币种契约同步到 H5 副本，并双向校验。
 *
 *   node scripts/loop-v/sync-shared-currency.js            # 同步 + 校验（写 H5 副本）
 *   node scripts/loop-v/sync-shared-currency.js --check    # 只校验（CI 用，drift 即 exit 1）
 *
 * H5 副本文件：src/h5/src/utils/shared-currency-contract.js（ESM export）。
 * 单一事实源：src/api/lib/shared-currencies.js（手工编辑）。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API_SRC = path.resolve(__dirname, '../../lib/shared-currencies.js');
const H5_DEST = path.resolve(__dirname, '../../../h5/src/utils/shared-currency-contract.js');

function main() {
  const checkOnly = process.argv.includes('--check');
  // 读取 API 侧真实契约（require 拿运行时对象，避免文本解析歧义）
  delete require.cache[require.resolve(API_SRC)];
  const shared = require(API_SRC);

  const header = `/**
 * shared-currency-contract.js — V13（LOOP-V）：共享币种契约的 H5 副本。
 *
 * 单一事实源在 \`base/src/api/lib/shared-currencies.js\`（API 侧，require 可测）。
 * 本文件由 scripts/loop-v/sync-shared-currency.js **生成**并在 regression 断言同步
 * （drift = 失败）。手工编辑无效——改契约请改 API 侧源文件后重跑同步脚本。
 *
 * 契约内容与 API lib/shared-currencies.js 完全一致：
 *   CURRENCIES 白名单（MXN/COP/CLP/PEN/USD）、SETTLEMENT 四币、COUNTRY_CURRENCY、
 *   LOCALE_DISPLAY_CURRENCY（locale→展示币，全部落在白名单内）。
 */

export const CURRENCIES = ${JSON.stringify(shared.CURRENCIES, null, 2)};

export const SETTLEMENT = ${JSON.stringify(shared.SETTLEMENT)};

export const COUNTRY_CURRENCY = ${JSON.stringify(shared.COUNTRY_CURRENCY)};

export const LOCALE_DISPLAY_CURRENCY = ${JSON.stringify(shared.LOCALE_DISPLAY_CURRENCY, null, 2)};

export function isSupported(code) {
  return !!CURRENCIES[String(code || '').toUpperCase()];
}
`;

  if (checkOnly) {
    const current = fs.readFileSync(H5_DEST, 'utf8');
    const norm = (s) => s.replace(/\r\n/g, '\n');
    if (norm(current) !== norm(header)) {
      console.error('[sync-shared-currency] DRIFT: H5 副本与 API 契约不一致——重跑 node scripts/loop-v/sync-shared-currency.js');
      process.exit(1);
    }
    console.log('[sync-shared-currency] check OK（无漂移）');
    return;
  }

  fs.writeFileSync(H5_DEST, header.replace(/\r\n/g, '\n'), 'utf8');
  console.log('[sync-shared-currency] synced →', path.relative(path.resolve(__dirname, '../../../..'), H5_DEST));

  // 自检：白名单一致性
  const whitelist = Object.keys(shared.CURRENCIES).sort().join(',');
  console.log('[sync-shared-currency] whitelist =', whitelist);
  if (whitelist !== 'CLP,COP,MXN,PEN,USD') { console.error('白名单漂移'); process.exit(1); }
}

main();
