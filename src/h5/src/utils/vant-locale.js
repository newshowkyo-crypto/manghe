/**
 * LOOP-M M31（G-139）：Vant 全局西语 locale——与 i18n 三语言同步。
 *   缺口（L63 浏览器实跑发现）：van-picker/van-dialog/van-calendar/van-uploader 默认中文按钮
 *   （取消/确认）会露给西语用户。Vant 官方语言包无 es-MX/es-419 分卷——西语统一用 es-ES
 *   （Cancelar/Confirmar/Eliminar 等，与 es-MX 通用），英语用 en-US。
 *   规则（G-04 三语言策略保持）：es-MX|es-419 → es-ES；en-US → en-US；其它回落 es-ES。
 *   用法：initVantLocale(locale)——main.js 启动时调用一次；setLocale 后再次调用同步。
 */
import { Locale } from 'vant'
import esES from 'vant/lib/locale/lang/es-ES'
import enUS from 'vant/lib/locale/lang/en-US'

let initialized = false

/** 按 i18n 语言映射 vant locale 并全局应用 */
export function initVantLocale(locale) {
  const lang = String(locale || '')
  const vantLang = lang.startsWith('es') ? 'es-ES' : lang.startsWith('en') ? 'en-US' : 'es-ES'
  Locale.use(vantLang, vantLang === 'es-ES' ? esES : enUS)
  Locale.setLocale(vantLang)
  initialized = true
  return vantLang
}

export function vantLocaleReady() { return initialized }
