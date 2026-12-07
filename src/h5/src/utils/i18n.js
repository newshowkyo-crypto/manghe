import { createI18n } from 'vue-i18n'

// LOOP-U U19：全部目标语言纳入运行时注册表——磁盘 13 包全部 import.meta.glob 加载，
// 每语言声明 endonym 名称、短标、方向（RTL）与回退链。G-04 的三语言「按国别自动」策略保留为
// detectLocale 的国别映射；手动切换入口见 LanguagePicker（U20），二者共用同一 STORAGE_KEY。
// 回退链：任意语言缺键 → en-US → 兜底西语提示（missing 钩子，保持不变）。
const localeModules = import.meta.glob('../locales/*.json', { eager: true, import: 'default' })

// 语言注册表（value=文件名不含 .json；label=本地化名称 endonym；rtl=布局方向）
export const LOCALES = [
  { value: 'es-MX', label: 'Español (México)', short: 'MX', rtl: false },
  { value: 'es-419', label: 'Español LATAM', short: 'ES', rtl: false },
  { value: 'es-AR', label: 'Español (Argentina)', short: 'AR', rtl: false, fallbackTo: 'es-419', hidden: true },
  { value: 'es-CL', label: 'Español (Chile)', short: 'CL', rtl: false },
  { value: 'es-CO', label: 'Español (Colombia)', short: 'CO', rtl: false },
  { value: 'es-PE', label: 'Español (Perú)', short: 'PE', rtl: false },
  { value: 'es-ES', label: 'Español (España)', short: 'ES', rtl: false },
  { value: 'en-US', label: 'English', short: 'EN', rtl: false },
  { value: 'pt-BR', label: 'Português (Brasil)', short: 'BR', rtl: false },
  { value: 'fr-FR', label: 'Français', short: 'FR', rtl: false, fallbackTo: 'en-US', hidden: true },
  { value: 'de-DE', label: 'Deutsch', short: 'DE', rtl: false, fallbackTo: 'en-US', hidden: true },
  { value: 'it-IT', label: 'Italiano', short: 'IT', rtl: false, fallbackTo: 'en-US', hidden: true },
  { value: 'ja-JP', label: '日本語', short: 'JA', rtl: false },
  { value: 'ko-KR', label: '한국어', short: 'KO', rtl: false },
  { value: 'zh-CN', label: '简体中文', short: 'CN', rtl: false },
  { value: 'zh-TW', label: '繁體中文', short: 'TW', rtl: false },
  { value: 'ar-AE', label: 'العربية', short: 'AR', rtl: true },
]

// 磁盘上有包但注册表无条目的语言（ defensive：仍可被 STORAGE 选中，回退 en-US）
const messages = {}
for (const [path, mod] of Object.entries(localeModules)) {
  const name = path.replace('../locales/', '').replace('.json', '')
  messages[name] = mod
}

// 国别 → 语言（region-policy / geo 头写入 v6_geo_country；MX 专属 es-MX，其它西语国 es-419）
export const COUNTRY_LOCALE = {
  MX: 'es-MX', AR: 'es-AR', CL: 'es-CL', CO: 'es-CO', PE: 'es-PE', ES: 'es-ES',
  BR: 'pt-BR', FR: 'fr-FR', DE: 'de-DE', IT: 'it-IT', JP: 'ja-JP', KR: 'ko-KR',
  CN: 'zh-CN', TW: 'zh-TW', AE: 'ar-AE', SA: 'ar-AE',
}
const GEO_KEY = 'v6_geo_country'
const STORAGE_KEY = 'v6_locale'

export function localeForCountry(cc) {
  return COUNTRY_LOCALE[String(cc || '').toUpperCase()] || 'es-419'
}

function detectLocale() {
  const registered = (v) => !!messages[v]
  const resolve = (v) => {
    if (!v) return null
    if (registered(v)) return v
    // 别名归一（es-AR 等）→ 注册表别名条目声明 fallbackTo
    const alias = LOCALES.find((l) => l.value === v && l.fallbackTo)
    if (alias && registered(alias.fallbackTo)) return alias.fallbackTo
    // 语言主副标签匹配（es-CO 缺包 → es-419）
    const lang = v.split('-')[0]
    const sameLang = LOCALES.find((l) => l.value.startsWith(lang + '-') && registered(l.value) && !l.hidden)
    if (sameLang) return sameLang.value
    return null
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    const savedResolved = resolve(saved)
    if (savedResolved) return savedResolved
  } catch (e) { /* ignore */ }
  // 无有效偏好：按 geo 国别映射；无国别信息维持 es-MX
  try {
    const geo = localStorage.getItem(GEO_KEY)
    if (geo) {
      const byGeo = resolve(localeForCountry(geo))
      if (byGeo) return byGeo
    }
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
    // 缺键兜底：不把键名原文渲染给用户，给通用西语提示（N20 语义，面向全语言保持西语合规文案）
    return 'Información no disponible'
  },
  messages,
})

export function setLocale(locale) {
  const resolved = (() => {
    if (messages[locale]) return locale
    const alias = LOCALES.find((l) => l.value === locale && l.fallbackTo)
    return alias && messages[alias.fallbackTo] ? alias.fallbackTo : null
  })()
  if (!resolved) return false
  i18n.global.locale.value = resolved
  // M31/U22：Vant 组件库语言随切换同步
  import('./vant-locale').then((m) => m.initVantLocale(resolved)).catch(() => {})
  try { localStorage.setItem(STORAGE_KEY, resolved) } catch (e) { /* ignore */ }
  document.documentElement.setAttribute('lang', resolved)
  // RTL 支持（U24）：ar-AE 全局 dir=rtl（styles/rtl.css 适配 nav-bar/tabbar/卡片）
  const cfg = LOCALES.find((l) => l.value === resolved)
  document.documentElement.setAttribute('dir', cfg?.rtl ? 'rtl' : 'ltr')
  return true
}

export function getLocale() {
  return i18n.global.locale.value
}
