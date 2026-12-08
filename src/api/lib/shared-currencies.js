/**
 * shared-currencies.js — V13（LOOP-V）：前后端共享交易币种单一事实源。
 *
 * 本文件是唯一的币种契约定义；两份消费副本（API lib/currency.js 的 CURRENCIES、
 * H5 utils/currency.js 的 LOCALE_CURRENCY_MAP）必须由它派生：
 *   - API：交易白名单（能下单/入账的币）＝ settle 四币 + USD（展示兜底）。
 *   - H5：任何 locale 的展示币种必须落在白名单内——非白名单 locale 一律回落本站主币 MXN
 *     （展示币 ≠ 结算币：界面语言可以任意，钱只用白名单币种）。
 *
 * 契约（V13 冻结）：
 *   SETTLEMENT = ['MXN','COP','CLP','PEN']（API applyMemberCurrency/COUNTRY_CURRENCY 同源）
 *   DISPLAY_EXTRA = ['USD']（非开放地区展示兜底）
 *   不存在的币（CNY/TWD/JPY/EUR/BRL/KRW/AED）不得出现在任何消费副本。
 */
'use strict';

const CURRENCIES = {
  MXN: { code: 'MXN', minor: 2, symbol: 'MX$' },
  COP: { code: 'COP', minor: 0, symbol: 'COP$' },
  CLP: { code: 'CLP', minor: 0, symbol: 'CLP$' },
  PEN: { code: 'PEN', minor: 2, symbol: 'S/' },
  USD: { code: 'USD', minor: 2, symbol: 'US$' },
};

const SETTLEMENT = ['MXN', 'COP', 'CLP', 'PEN'];
const COUNTRY_CURRENCY = { MX: 'MXN', CO: 'COP', CL: 'CLP', PE: 'PEN' };

/** locale → 展示币（全部在白名单内；未知 locale 回 MXN）。
 *  展示币只决定符号与文案，不改变交易结算币（后者由会员 currency_code 锁定）。 */
const LOCALE_DISPLAY_CURRENCY = {
  'es-MX': 'MXN', 'es-419': 'MXN', 'es-AR': 'MXN', 'es-CL': 'CLP', 'es-CO': 'COP', 'es-PE': 'PEN', 'es-ES': 'MXN',
  'en-US': 'USD', 'pt-BR': 'MXN', 'fr-FR': 'MXN', 'de-DE': 'MXN', 'it-IT': 'MXN',
  'ja-JP': 'MXN', 'ko-KR': 'MXN', 'zh-CN': 'MXN', 'zh-TW': 'MXN', 'ar-AE': 'MXN',
};

function isSupported(code) {
  return !!CURRENCIES[String(code || '').toUpperCase()];
}

module.exports = { CURRENCIES, SETTLEMENT, COUNTRY_CURRENCY, LOCALE_DISPLAY_CURRENCY, isSupported };
