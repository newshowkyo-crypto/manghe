// labels.js — 界面内部值 → 本地化标签（履约类型 / 奖品等级 / 房间状态）
// 后端枚举原样直出会显示成英文（stock / CASH / waiting…），统一在这里经 i18n 映射到 labels.*；
// 未收录的值原样返回（SSR / SR / R / N 等通用缩写保持不变），空值返回空串。
import { i18n } from './i18n'

const FULFILL = { stock: 'labels.physical', digital: 'labels.digital', dropship: 'labels.dropship' }
const LEVEL = { CASH: 'labels.cash' }
const ROOM = { waiting: 'labels.waiting', running: 'labels.running', settled: 'labels.settled' }

function lookup(map, value) {
  const key = Object.prototype.hasOwnProperty.call(map, value) ? map[value] : ''
  return key ? i18n.global.t(key) : (value || '')
}

/** 履约类型：stock → Físico，digital → Digital，dropship → Envío directo */
export function fulfillLabel(type) { return lookup(FULFILL, type) }

/** 奖品等级（不区分大小写）：CASH → Efectivo；其余（SSR / SR / R / N…）原样 */
export function levelLabel(level) { return lookup(LEVEL, String(level == null ? '' : level).toUpperCase()) }

/** 房间状态：waiting → Esperando，running → En curso，settled → Finalizada */
export function roomStatusLabel(status) { return lookup(ROOM, status) }
