// Vue 插件：全局注入货币格式化方法
import { getCurrencySymbol, formatCurrency, formatDate, formatDateTime, formatNumber } from './currency'
import { fmtMinor } from './money' // F02：多国金额全局入口（组件模板直接 mxMoney(...)）

const STORAGE_KEY = 'v6_locale'

/**
 * 获取当前 locale
 * @returns {string} 语言代码
 */
function getCurrentLocale() {
  try {
    return localStorage.getItem(STORAGE_KEY) || 'es-MX'
  } catch (e) {
    return 'es-MX'
  }
}

export default {
  install(app) {
    // 全局属性
    app.config.globalProperties.$currencySymbol = getCurrencySymbol(getCurrentLocale())
    app.config.globalProperties.$formatCurrency = (value, options) => {
      return formatCurrency(value, getCurrentLocale(), options)
    }
    app.config.globalProperties.$formatDate = (date, options) => {
      return formatDate(date, getCurrentLocale(), options)
    }
    app.config.globalProperties.$formatDateTime = (date) => {
      return formatDateTime(date, getCurrentLocale())
    }
    app.config.globalProperties.$formatNumber = (value, decimals) => {
      return formatNumber(value, getCurrentLocale(), decimals)
    }
    app.config.globalProperties.mxMoney = fmtMinor // F02

    // 提供响应式 locale 引用
    app.provide('locale', {
      current: getCurrentLocale(),
      getCurrencySymbol,
      formatCurrency,
      formatDate,
      formatDateTime,
      formatNumber,
    })
  }
}
