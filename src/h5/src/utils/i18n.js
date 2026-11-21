import { createI18n } from 'vue-i18n'

// Vite 8 + rolldown：JSON 导入需用 import.meta.glob 显式加载
const localeModules = import.meta.glob('../locales/*.json', { eager: true, import: 'default' })

const zhCN = localeModules['../locales/zh-CN.json']
const zhTW = localeModules['../locales/zh-TW.json']
const enUS = localeModules['../locales/en-US.json']
const es419 = localeModules['../locales/es-419.json']
const esMX = localeModules['../locales/es-MX.json']
const jaJP = localeModules['../locales/ja-JP.json']
const esES = localeModules['../locales/es-ES.json']
const ptBR = localeModules['../locales/pt-BR.json']
const koKR = localeModules['../locales/ko-KR.json']
const arAE = localeModules['../locales/ar-AE.json']

// 语言标签使用本地化名称（endonym），不随界面语言变化
export const LOCALES = [
  { value: 'zh-CN', label: '简体中文', short: '简', rtl: false },
  { value: 'zh-TW', label: '繁體中文', short: '繁', rtl: false },
  { value: 'en-US', label: 'English', short: 'EN', rtl: false },
  { value: 'es-MX', label: 'Español (México)', short: 'MX', rtl: false },
  { value: 'es-419', label: 'Español LATAM', short: 'ES', rtl: false },
  { value: 'ja-JP', label: '日本語', short: 'JA', rtl: false },
  { value: 'es-ES', label: 'Español España', short: 'ES', rtl: false },
  { value: 'pt-BR', label: 'Português BR', short: 'PT', rtl: false },
  { value: 'ko-KR', label: '한국어', short: 'KO', rtl: false },
  { value: 'ar-AE', label: 'العربية', short: 'AR', rtl: true },
]

const STORAGE_KEY = 'v6_locale'

function detectLocale() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && LOCALES.some(l => l.value === saved)) return saved
  } catch (e) { /* ignore */ }
  const nav = (navigator.language || 'zh-CN').toLowerCase()
  if (nav.startsWith('zh')) {
    return /tw|hk|mo|hant/.test(nav) ? 'zh-TW' : 'zh-CN'
  }
  if (nav.startsWith('es')) {
    return /es-es|es-es/.test(nav) ? 'es-ES' : 'es-419'
  }
  if (nav.startsWith('ja')) return 'ja-JP'
  if (nav.startsWith('pt')) return 'pt-BR'
  if (nav.startsWith('ko')) return 'ko-KR'
  if (nav.startsWith('ar')) return 'ar-AE'
  return 'es-MX'  // MX 站默认语言（J21）
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: detectLocale(),
  fallbackLocale: 'zh-CN',
  silentTranslationWarn: true,
  silentFallbackWarn: true,
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    'zh-CN': zhCN,
    'zh-TW': zhTW,
    'en-US': enUS,
    'es-419': es419,
    'es-MX': esMX,
    'ja-JP': jaJP,
    'es-ES': esES,
    'pt-BR': ptBR,
    'ko-KR': koKR,
    'ar-AE': arAE,
  },
})

export function setLocale(locale) {
  i18n.global.locale.value = locale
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
// Force HMR reload - 1794333047
