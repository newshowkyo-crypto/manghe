import { createI18n } from 'vue-i18n'

// LOOP-K N20（G-04）：只维护三种语言——es-MX（墨西哥）、es-419（其它西语国家）、en-US；
// 语言按国别自动决定，本站不提供手动切换语言的入口。其余 10 个语言包文件留在磁盘上，不被加载。
const localeModules = import.meta.glob('../locales/{en-US,es-MX,es-419}.json', { eager: true, import: 'default' })

const enUS = localeModules['../locales/en-US.json']
const es419 = localeModules['../locales/es-419.json']
const esMX = localeModules['../locales/es-MX.json']

// 语言标签使用本地化名称（endonym）。清单只供 detectLocale 校验已保存的偏好，不是任何切换器的数据源
export const LOCALES = [
  { value: 'en-US', label: 'English', short: 'EN', rtl: false },
  { value: 'es-MX', label: 'Español (México)', short: 'MX', rtl: false },
  { value: 'es-419', label: 'Español LATAM', short: 'ES', rtl: false },
]

const STORAGE_KEY = 'v6_locale'

// N20（G-04）：墨西哥 → es-MX，其它国家 → es-419
export const COUNTRY_LOCALE = { MX: 'es-MX' }
const GEO_KEY = 'v6_geo_country'

export function localeForCountry(cc) {
  return COUNTRY_LOCALE[String(cc || '').toUpperCase()] || 'es-419'
}

function detectLocale() {
  const valid = (v) => LOCALES.some(l => l.value === v)
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && valid(saved)) return saved
    // 已保存的旧偏好（zh-CN / es-CO / pt-BR 等已不在 LOCALES 里）按国别自动回落
    if (saved) {
      const byGeo = (() => { try { return localStorage.getItem(GEO_KEY) } catch (e) { return null } })()
      const locale = localeForCountry(byGeo)
      try { localStorage.setItem(STORAGE_KEY, locale) } catch (e) { /* ignore */ }
      return locale
    }
  } catch (e) { /* ignore */ }
  // 无偏好时按 geo 国别映射（router 守卫取回 region-policy 后写入）；无国别信息维持 es-MX
  try {
    const geo = localStorage.getItem(GEO_KEY)
    if (geo) return localeForCountry(geo)
  } catch (e) { /* ignore */ }
  return 'es-MX'
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: detectLocale(),
  fallbackLocale: 'en-US',
  silentTranslationWarn: true,
  silentFallbackWarn: true,
  missingWarn: false,
  fallbackWarn: false,
  missing: (locale, key) => {
    // N20：当前语言与回退语言都缺的键，不把键名原文渲染给用户，给一句通用西语提示
    return 'Información no disponible'
  },
  messages: {
    'en-US': enUS,
    'es-419': es419,
    'es-MX': esMX,
  },
})

export function setLocale(locale) {
  i18n.global.locale.value = locale
  // M31：Vant 组件库按钮文案随语言同步（避免切换语言后 vant 仍是旧 locale）
  // 动态 import（ESM）：切换是用户手势低频操作，异步同步可接受
  import('./vant-locale').then((m) => m.initVantLocale(locale)).catch(() => {})
  try { localStorage.setItem(STORAGE_KEY, locale) } catch (e) { /* ignore */ }
  document.documentElement.setAttribute('lang', locale)
  // RTL支持
  const localeConfig = LOCALES.find(l => l.value === locale)
  const isRTL = localeConfig?.rtl || false
  document.documentElement.setAttribute('dir', isRTL ? 'rtl' : 'ltr')
}

export function getLocale() {
  return i18n.global.locale.value
}
