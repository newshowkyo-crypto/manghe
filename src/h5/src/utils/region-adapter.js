/**
 * 地区服务适配模块
 * 处理地区特定的服务适配、fallback、本地化
 */

import { getCurrentSite, getSiteCompliance, isFeatureAvailable } from './sites'

// 地区配置
const REGION_CONFIG = {
  CN: {
    name: 'China Mainland', // M34：旧值「中国大陆」为中文技术文案——bundle 内不露中文
    nameEn: 'China Mainland',
    locales: ['zh-CN', 'zh-TW', 'en-US'],
    currencies: ['USD'], // U25：出口结算白名单无 CNY
    paymentMethods: ['alipay', 'wechat'],
    withdrawMethods: ['bank', 'alipay'],
    authMethods: ['email', 'phone', 'wechat'],
    requiresRealName: true,
    minAge: 18,
    supportUrl: 'https://support.v6max.com/cn',
  },
  US: {
    name: 'United States',
    locales: ['en-US'],
    currencies: ['USD'],
    paymentMethods: ['card', 'paypal'],
    withdrawMethods: ['bank', 'paypal'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 18,
    supportUrl: 'https://support.v6max.com/us',
  },
  MX: {
    name: 'México',
    locales: ['es-419', 'en-US'],
    currencies: ['MXN', 'USD'],
    paymentMethods: ['card', 'oxxo'],
    withdrawMethods: ['bank'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 18,
    supportUrl: 'https://support.v6max.com/mx',
  },
  BR: {
    name: 'Brasil',
    locales: ['pt-BR', 'en-US'],
    currencies: ['USD'], // U25：BRL 不在结算白名单（BR 硬隔离）
    paymentMethods: ['card', 'pix'],
    withdrawMethods: ['bank', 'pix'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 18,
    supportUrl: 'https://support.v6max.com/br',
  },
  JP: {
    name: 'Japan', // M34：旧值「日本」为中文技术文案
    nameEn: 'Japan',
    locales: ['ja-JP', 'en-US'],
    currencies: ['USD'], // U25：JPY 不在结算白名单
    paymentMethods: ['card', 'konbini'],
    withdrawMethods: ['bank'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 20,
    supportUrl: 'https://support.v6max.com/jp',
  },
  KR: {
    name: '대한민국',
    locales: ['ko-KR', 'en-US'],
    currencies: ['USD'], // U25：KRW 不在结算白名单
    paymentMethods: ['card', 'kakaopay'],
    withdrawMethods: ['bank'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 19,
    supportUrl: 'https://support.v6max.com/kr',
  },
  AE: {
    name: 'الإمارات',
    locales: ['ar-AE', 'en-US'],
    currencies: ['USD'], // U25：AED 不在结算白名单
    paymentMethods: ['card', 'applepay'],
    withdrawMethods: ['bank'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 21,
    supportUrl: 'https://support.v6max.com/ae',
  },
  EU: {
    name: 'Europe',
    locales: ['en-US', 'es-ES', 'pt-BR', 'de-DE', 'fr-FR', 'it-IT'],
    currencies: ['USD'], // U25：EUR/GBP 不在结算白名单
    paymentMethods: ['card', 'paypal', 'sofort'],
    withdrawMethods: ['bank', 'paypal'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 18,
    supportUrl: 'https://support.v6max.com/eu',
  },
  DEFAULT: {
    name: 'International',
    locales: ['en-US'],
    currencies: ['USD'],
    paymentMethods: ['card', 'paypal'],
    withdrawMethods: ['bank', 'paypal'],
    authMethods: ['email', 'google'],
    requiresRealName: false,
    minAge: 18,
    supportUrl: 'https://support.v6max.com',
  },
}

// 获取地区配置
export function getRegionConfig(regionCode = null) {
  if (!regionCode) {
    regionCode = detectRegion()
  }
  return REGION_CONFIG[regionCode] || REGION_CONFIG.DEFAULT
}

// 检测用户地区
export function detectRegion() {
  try {
    // 1. 从 URL 参数获取
    const urlParams = new URLSearchParams(window.location.search)
    const regionParam = urlParams.get('region')
    if (regionParam && REGION_CONFIG[regionParam]) return regionParam

    // 2. 从 localStorage 获取
    const saved = localStorage.getItem('v6_region')
    if (saved && REGION_CONFIG[saved]) return saved

    // 3. 根据浏览器语言检测
    const nav = (navigator.language || 'en-US').toLowerCase()
    
    // 中文
    if (/^zh/.test(nav)) return 'CN'
    // 日语
    if (/^ja/.test(nav)) return 'JP'
    // 韩语
    if (/^ko/.test(nav)) return 'KR'
    // 阿拉伯语
    if (/^ar/.test(nav)) return 'AE'
    // 西班牙语（墨西哥/拉丁美洲）
    if (/^es-(mx|ar|co|cl|pe)/.test(nav)) return 'MX'
    if (/^es/.test(nav)) return 'EU'
    // 葡萄牙语（巴西）
    if (/^pt-br/.test(nav)) return 'BR'
    if (/^pt/.test(nav)) return 'EU'
    // 英语（美国）
    if (/^en-us/.test(nav)) return 'US'
    if (/^en/.test(nav)) return 'DEFAULT'

    // 默认
    return 'DEFAULT'
  } catch (e) {
    return 'DEFAULT'
  }
}

// 设置用户地区
export function setRegion(regionCode) {
  if (!REGION_CONFIG[regionCode]) {
    console.warn(`Unknown region: ${regionCode}`)
    return false
  }
  try {
    localStorage.setItem('v6_region', regionCode)
    document.documentElement.setAttribute('data-region', regionCode)
  } catch (e) { /* ignore */ }
  return true
}

// 获取地区可用的支付方式
export function getAvailablePaymentMethods(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.paymentMethods
}

// 获取地区可用的提现方式
export function getAvailableWithdrawMethods(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.withdrawMethods
}

// 获取地区可用的认证方式
export function getAvailableAuthMethods(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.authMethods
}

// 检查地区是否需要实名认证
export function requiresRealName(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.requiresRealName
}

// 获取地区最低年龄
export function getMinAge(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.minAge
}

// 获取地区支持 URL
export function getSupportUrl(regionCode = null) {
  const config = getRegionConfig(regionCode)
  return config.supportUrl
}

// 地区服务 fallback 处理
export function getRegionWithFallback(regionCode, fallbackRegion = 'DEFAULT') {
  const config = REGION_CONFIG[regionCode]
  if (config) return config
  
  console.warn(`Region ${regionCode} not found, using fallback: ${fallbackRegion}`)
  return REGION_CONFIG[fallbackRegion]
}

// 适配地区语言
export function adaptLocaleForRegion(regionCode, currentLocale) {
  const config = getRegionConfig(regionCode)
  
  // 如果当前语言在地区支持列表中，保持
  if (config.locales.includes(currentLocale)) {
    return currentLocale
  }
  
  // 否则返回地区默认语言
  return config.locales[0]
}

// 适配地区币种
export function adaptCurrencyForRegion(regionCode, currentCurrency) {
  const config = getRegionConfig(regionCode)
  
  // 如果当前币种在地区支持列表中，保持
  if (config.currencies.includes(currentCurrency)) {
    return currentCurrency
  }
  
  // 否则返回地区默认币种
  return config.currencies[0]
}

// 获取地区特定的合规提示
export function getRegionComplianceNotice(regionCode = null) {
  const config = getRegionConfig(regionCode)
  
  if (config.requiresRealName) {
    return {
      type: 'real_name',
      message: 'Se requiere verificación de identidad en esta región', // M34：旧值中文技术文案，用户可见字段统一西语
      messageEn: 'Real-name verification required in this region',
      required: true,
    }
  }
  
  return null
}

// 初始化地区适配
export function initRegionAdapter() {
  const region = detectRegion()
  const config = getRegionConfig(region)
  
  // 设置地区标识到 document
  try {
    document.documentElement.setAttribute('data-region', region)
  } catch (e) { /* ignore */ }
  
  return {
    region,
    config,
    paymentMethods: config.paymentMethods,
    withdrawMethods: config.withdrawMethods,
    authMethods: config.authMethods,
    minAge: config.minAge,
    requiresRealName: config.requiresRealName,
  }
}

// 监听地区变化
export function watchRegionChange(callback) {
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === 'v6_region') {
        const newRegion = detectRegion()
        if (callback) callback(newRegion, getRegionConfig(newRegion))
      }
    })
  }
}

export default {
  REGION_CONFIG,
  getRegionConfig,
  detectRegion,
  setRegion,
  getAvailablePaymentMethods,
  getAvailableWithdrawMethods,
  getAvailableAuthMethods,
  requiresRealName,
  getMinAge,
  getSupportUrl,
  getRegionWithFallback,
  adaptLocaleForRegion,
  adaptCurrencyForRegion,
  getRegionComplianceNotice,
  initRegionAdapter,
  watchRegionChange,
}
