/**
 * 多站点配置模块
 * 支持多站点隔离、自动语言检测、手动覆盖、地区服务本地适配
 */

// 站点配置
export const SITES = {
  'default': {
    id: 'default',
    name: 'Caja Misteriosa MX',
    domain: 'm.cajamisteriosa.mx',
    locales: ['es-MX', 'es-419', 'en-US'],
    defaultLocale: 'es-MX',
    currencies: ['MXN', 'USD'],
    defaultCurrency: 'MXN',
    timezone: 'America/Mexico_City',
    features: {
      payment: ['spei', 'oxxo', 'card', 'usdt'],
      withdraw: ['spei'],
      auth: ['phone', 'email'],
    },
    compliance: {
      minAge: 18,
      restrictedRegions: ['BR'], // 约束 B11：巴西隔离
    },
  },
  'overseas': {
    id: 'overseas',
    name: 'V6MAX Global',
    domain: 'global.v6max.com',
    locales: ['en-US', 'es-ES', 'pt-BR', 'ko-KR', 'ja-JP', 'ar-AE'],
    defaultLocale: 'en-US',
    currencies: ['USD'], // U25：结算白名单出口（EUR/GBP/JPY 不支持）
    defaultCurrency: 'USD',
    timezone: 'UTC',
    features: {
      payment: ['card', 'paypal'],
      withdraw: ['bank', 'paypal'],
      auth: ['email', 'google'],
    },
    compliance: {
      minAge: 18,
      restrictedRegions: ['CN'],
    },
  },
  'latam': {
    id: 'latam',
    name: 'V6MAX LATAM',
    domain: 'latam.v6max.com',
    locales: ['es-419', 'pt-BR', 'en-US'],
    defaultLocale: 'es-419',
    currencies: ['MXN', 'COP', 'CLP', 'USD'], // U25：白名单四币+USD；BRL/ARS 不在结算白名单（BR/AR 硬隔离）
    defaultCurrency: 'MXN',
    timezone: 'America/Mexico_City',
    features: {
      payment: ['card', 'oxxo', 'pix'],
      withdraw: ['bank', 'pix'],
      auth: ['email', 'google'],
    },
    compliance: {
      minAge: 18,
      restrictedRegions: [],
    },
  },
}

// 当前站点 ID（从环境变量或 localStorage 获取）
export function getCurrentSiteId() {
  try {
    // 1. 优先从 URL 参数获取
    const urlParams = new URLSearchParams(window.location.search)
    const siteParam = urlParams.get('site')
    if (siteParam && SITES[siteParam]) return siteParam
  } catch (e) { /* ignore */ }

  try {
    // 2. 从 localStorage 获取
    const saved = localStorage.getItem('v6_site')
    if (saved && SITES[saved]) return saved
  } catch (e) { /* ignore */ }

  // 3. 根据域名自动检测
  try {
    const hostname = window.location.hostname
    if (hostname.includes('global.')) return 'overseas'
    if (hostname.includes('latam.')) return 'latam'
  } catch (e) { /* ignore */ }

  // 4. 默认站点
  return 'default'
}

// 获取当前站点配置
export function getCurrentSite() {
  const siteId = getCurrentSiteId()
  return SITES[siteId] || SITES.default
}

// 设置当前站点
export function setCurrentSite(siteId) {
  if (!SITES[siteId]) {
    console.warn(`Unknown site: ${siteId}`)
    return false
  }
  try {
    localStorage.setItem('v6_site', siteId)
  } catch (e) { /* ignore */ }
  return true
}

// 获取站点支持的语言
export function getSiteLocales(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.locales : []
}

// 获取站点默认语言
export function getSiteDefaultLocale(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.defaultLocale : 'zh-CN'
}

// 获取站点支持的币种
export function getSiteCurrencies(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.currencies : ['MXN'] // U25：兜底 MX（原 CNY 不在白名单）
}

// 获取站点默认币种
export function getSiteDefaultCurrency(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.defaultCurrency : 'MXN' // V13：白名单兜底（原 CNY 遗留）
}

// 获取站点时区
export function getSiteTimezone(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.timezone : 'Asia/Shanghai'
}

// 检测地区并推荐站点
export function detectRegionSite() {
  try {
    // 根据浏览器语言检测地区
    const nav = (navigator.language || 'zh-CN').toLowerCase()
    
    // 拉丁美洲
    if (/^es-(419|mx|ar|co|cl|pe)/.test(nav) || /^pt-br/.test(nav)) {
      return 'latam'
    }
    
    // 海外（英语/欧洲/其他）
    if (/^en/.test(nav) || /^es/.test(nav) || /^pt/.test(nav) || /^ko/.test(nav) || /^ja/.test(nav) || /^ar/.test(nav)) {
      return 'overseas'
    }
    
    // 默认中国站
    return 'default'
  } catch (e) {
    return 'default'
  }
}

// 检查功能是否在站点可用
export function isFeatureAvailable(feature, subFeature = null, siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  if (!site) return false
  
  if (!site.features[feature]) return false
  if (subFeature) {
    return site.features[feature].includes(subFeature)
  }
  return true
}

// 检查地区是否被限制
export function isRegionRestricted(regionCode, siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  if (!site) return false
  return site.compliance.restrictedRegions.includes(regionCode)
}

// 获取站点合规配置
export function getSiteCompliance(siteId = null) {
  const site = siteId ? SITES[siteId] : getCurrentSite()
  return site ? site.compliance : { minAge: 18, restrictedRegions: [] }
}

// 获取所有站点列表
export function getAllSites() {
  return Object.values(SITES)
}

// 初始化站点（应用启动时调用）
export function initSite() {
  const siteId = getCurrentSiteId()
  const site = SITES[siteId] || SITES.default
  
  // 设置站点标识到 document
  try {
    document.documentElement.setAttribute('data-site', site.id)
    document.documentElement.setAttribute('data-site-locale', site.defaultLocale)
    document.documentElement.setAttribute('data-site-currency', site.defaultCurrency)
    document.documentElement.setAttribute('data-site-timezone', site.timezone)
  } catch (e) { /* ignore */ }
  
  return site
}

// 监听站点变化
export function watchSiteChange(callback) {
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === 'v6_site') {
        const newSite = getCurrentSite()
        if (callback) callback(newSite)
      }
    })
  }
}

export default {
  SITES,
  getCurrentSite,
  setCurrentSite,
  getSiteLocales,
  getSiteDefaultLocale,
  getSiteCurrencies,
  getSiteDefaultCurrency,
  getSiteTimezone,
  detectRegionSite,
  isFeatureAvailable,
  isRegionRestricted,
  getSiteCompliance,
  getAllSites,
  initSite,
  watchSiteChange,
  getCurrentSiteId,
}
