/**
 * LOOP-M M31（G-139）：Vant 全局西语 locale——与 i18n 三语言同步。
 *   缺口（L63 浏览器实跑发现）：van-picker/van-dialog/van-calendar/van-uploader 默认中文按钮
 *   （取消/确认）会露给西语用户。Vant 官方语言包无 es-MX/es-419 分卷——西语统一用 es-ES
 *   （Cancelar/Confirmar/Eliminar 等，与 es-MX 通用），英语用 en-US。
 *   规则（G-04 三语言策略保持）：es-MX|es-419 → es-ES；en-US → en-US；其它回落 es-ES。
 *   用法：initVantLocale(locale)——main.js 启动时调用一次；setLocale 后再次调用同步。
 *   M33 浏览器实跑修正两处：
 *   1) vant 4 Locale 只有 use/messages/add（use 内含 lang.value 赋值即全局生效），
 *      不存在 setLocale——原调用在启动链上抛 TypeError 炸掉整个 app 挂载（#app 空白）。
 *   2) vant 语言包是 CJS module.exports={default:{...}}——Vite 转译下 import 进来带
 *      default 包裹层，直接 use 会把包裹层当语言包合并（cancel 键查空、工具栏按钮不渲染）。
 *      unwrap() 剥层后 use 才落到真实语言包。
 */
import { Locale } from 'vant'
import esESRaw from 'vant/lib/locale/lang/es-ES'
import enUSRaw from 'vant/lib/locale/lang/en-US'

// CJS interop：vant 语言包是 module.exports={default:{...}}——Vite 转译下 import 进来
// 带 default 包裹层，直接 use 会把包裹层当语言包 deepAssign（proxy 报 set 错且查不到 cancel 键）。
function unwrap(mod) {
  const m = mod && mod.default && (mod.cancel || mod.confirm || mod.name) ? mod : (mod && mod.default) || mod || {}
  return m
}
const esES = unwrap(esESRaw)
const enUS = unwrap(enUSRaw)

let initialized = false

/** 按 i18n 语言映射 vant locale 并全局应用 */
export function initVantLocale(locale) {
  const lang = String(locale || '')
  const vantLang = lang.startsWith('es') ? 'es-ES' : lang.startsWith('en') ? 'en-US' : 'es-ES'
  Locale.use(vantLang, vantLang === 'es-ES' ? esES : enUS)
  initialized = true
  return vantLang
}

export function vantLocaleReady() { return initialized }
