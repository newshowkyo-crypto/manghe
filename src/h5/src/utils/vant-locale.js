/**
 * LOOP-M M31 → LOOP-U U22：Vant 组件语言与 i18n 全语言同步。
 *   Vant 官方语言包无 es-MX/es-419 分卷——西语统一 es-ES（Cancelar/Confirmar/Eliminar 与 MX 通用）。
 *   U22 扩展映射：13 前台语言 → Vant 官方 39 包里最近的语言（懒加载，切到才 import）。
 *   历史坑（M33 修正，保持）：Locale 只有 use/messages/add；语言包是 CJS module.exports={default:{...}}，
 *   必须 unwrap() 剥层再 use。
 */
import { Locale } from 'vant'
import esESRaw from 'vant/lib/locale/lang/es-ES'
import enUSRaw from 'vant/lib/locale/lang/en-US'

function unwrap(mod) {
  const m = mod && mod.default && (mod.cancel || mod.confirm || mod.name) ? mod : (mod && mod.default) || mod || {}
  return m
}
const esES = unwrap(esESRaw)
const enUS = unwrap(enUSRaw)

// i18n 语言 → vant 语言代码（直用官方分卷；无分卷的映射到最近语言）
const VANT_LANG_MAP = {
  'es-MX': ['es-ES', esES], 'es-419': ['es-ES', esES], 'es-AR': ['es-ES', esES], 'es-CL': ['es-ES', esES],
  'es-CO': ['es-ES', esES], 'es-PE': ['es-ES', esES], 'es-ES': ['es-ES', esES],
  'en-US': ['en-US', enUS],
}
const VANT_ASYNC_MAP = {
  'pt-BR': () => import('vant/lib/locale/lang/pt-BR'),
  'ja-JP': () => import('vant/lib/locale/lang/ja-JP'),
  'ko-KR': () => import('vant/lib/locale/lang/ko-KR'),
  'zh-CN': () => import('vant/lib/locale/lang/zh-CN'),
  'zh-TW': () => import('vant/lib/locale/lang/zh-TW'),
  'ar-AE': () => import('vant/lib/locale/lang/ar-SA'), // vant 无 ar-AE，阿语统一 ar-SA
}

const applied = new Set()

/** 按 i18n 语言映射 vant locale 并全局应用（幂等：同语言只应用一次；异步包加载完成前先用西语兜底） */
export async function initVantLocale(locale) {
  const lang = String(locale || '')
  const sync = VANT_LANG_MAP[lang]
  if (sync) {
    Locale.use(sync[0], sync[1])
    applied.add(lang)
    return sync[0]
  }
  const loader = VANT_ASYNC_MAP[lang]
  if (loader) {
    if (applied.has('lang:' + lang)) return lang
    try {
      const mod = await loader()
      const pack = unwrap(mod)
      if (pack && (pack.cancel || pack.confirm)) {
        Locale.use(lang, pack)
        applied.add('lang:' + lang)
        return lang
      }
    } catch { /* 官方包缺失 → es-ES 兜底 */ }
  }
  Locale.use('es-ES', esES)
  applied.add(lang)
  return 'es-ES'
}

export function vantLocaleReady() { return applied.size > 0 }
