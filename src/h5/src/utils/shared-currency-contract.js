/**
 * shared-currency-contract.js — V13（LOOP-V）：共享币种契约的 H5 副本。
 *
 * 单一事实源在 `base/src/api/lib/shared-currencies.js`（API 侧，require 可测）。
 * 本文件由 scripts/loop-v/sync-shared-currency.js **生成**并在 regression 断言同步
 * （drift = 失败）。手工编辑无效——改契约请改 API 侧源文件后重跑同步脚本。
 *
 * 契约内容与 API lib/shared-currencies.js 完全一致：
 *   CURRENCIES 白名单（MXN/COP/CLP/PEN/USD）、SETTLEMENT 四币、COUNTRY_CURRENCY、
 *   LOCALE_DISPLAY_CURRENCY（locale→展示币，全部落在白名单内）。
 */

export const CURRENCIES = {
  "MXN": {
    "code": "MXN",
    "minor": 2,
    "symbol": "MX$"
  },
  "COP": {
    "code": "COP",
    "minor": 0,
    "symbol": "COP$"
  },
  "CLP": {
    "code": "CLP",
    "minor": 0,
    "symbol": "CLP$"
  },
  "PEN": {
    "code": "PEN",
    "minor": 2,
    "symbol": "S/"
  },
  "USD": {
    "code": "USD",
    "minor": 2,
    "symbol": "US$"
  }
};

export const SETTLEMENT = ["MXN","COP","CLP","PEN"];

export const COUNTRY_CURRENCY = {"MX":"MXN","CO":"COP","CL":"CLP","PE":"PEN"};

export const LOCALE_DISPLAY_CURRENCY = {
  "es-MX": "MXN",
  "es-419": "MXN",
  "es-AR": "MXN",
  "es-CL": "CLP",
  "es-CO": "COP",
  "es-PE": "PEN",
  "es-ES": "MXN",
  "en-US": "USD",
  "pt-BR": "MXN",
  "fr-FR": "MXN",
  "de-DE": "MXN",
  "it-IT": "MXN",
  "ja-JP": "MXN",
  "ko-KR": "MXN",
  "zh-CN": "MXN",
  "zh-TW": "MXN",
  "ar-AE": "MXN"
};

export function isSupported(code) {
  return !!CURRENCIES[String(code || '').toUpperCase()];
}
