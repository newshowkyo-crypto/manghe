/**
 * 主题管理模块
 * 处理暗色模式切换、持久化、系统偏好检测、降级
 */

const THEME_STORAGE_KEY = 'v6_theme'
const THEME_ATTRIBUTE = 'data-theme'

/**
 * 获取当前主题
 * @returns {'light'|'dark'} 当前主题
 */
export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') {
      return saved
    }
  } catch (e) { /* ignore */ }
  return 'light'
}

/**
 * 设置主题
 * @param {'light'|'dark'} theme - 主题
 */
export function setTheme(theme) {
  const validTheme = theme === 'dark' ? 'dark' : 'light'
  try {
    localStorage.setItem(THEME_STORAGE_KEY, validTheme)
  } catch (e) { /* ignore */ }
  applyTheme(validTheme)
}

/**
 * 切换主题
 */
export function toggleTheme() {
  const current = getTheme()
  setTheme(current === 'dark' ? 'light' : 'dark')
}

/**
 * 应用主题到DOM
 * @param {'light'|'dark'} theme - 主题
 */
export function applyTheme(theme) {
  const root = document.documentElement
  if (theme === 'dark') {
    root.setAttribute(THEME_ATTRIBUTE, 'dark')
  } else {
    root.removeAttribute(THEME_ATTRIBUTE)
  }
}

/**
 * 检测系统主题偏好
 * @returns {'light'|'dark'} 系统偏好
 */
export function detectSystemTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

/**
 * 初始化主题
 * 优先级：用户保存 > 系统偏好 > 默认亮色
 */
export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved)
      return saved
    }
  } catch (e) { /* ignore */ }
  
  // 无保存时检测系统偏好
  const systemTheme = detectSystemTheme()
  applyTheme(systemTheme)
  return systemTheme
}

/**
 * 监听系统主题变化
 * @param {Function} callback - 变化回调
 */
export function watchSystemTheme(callback) {
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e) => {
      // 只有用户未手动设置时才响应系统变化
      try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY)
        if (!saved) {
          applyTheme(e.matches ? 'dark' : 'light')
          if (callback) callback(e.matches ? 'dark' : 'light')
        }
      } catch (err) { /* ignore */ }
    }
    if (mq.addEventListener) {
      mq.addEventListener('change', handler)
    } else if (mq.addListener) {
      mq.addListener(handler)
    }
  }
}

/**
 * 检查是否支持暗色模式
 * @returns {boolean}
 */
export function supportsDarkMode() {
  return typeof window !== 'undefined' && 
         typeof window.matchMedia === 'function' &&
         window.matchMedia('(prefers-color-scheme: dark)').matches !== undefined
}

/**
 * 检查是否应该使用暗色模式（基于系统偏好）
 * @returns {boolean}
 */
export function shouldUseDarkMode() {
  return detectSystemTheme() === 'dark'
}

/**
 * 重置主题为系统偏好
 */
export function resetTheme() {
  try {
    localStorage.removeItem(THEME_STORAGE_KEY)
  } catch (e) { /* ignore */ }
  const systemTheme = detectSystemTheme()
  applyTheme(systemTheme)
  return systemTheme
}

// 导出主题常量
export const THEMES = {
  LIGHT: 'light',
  DARK: 'dark',
}

export const THEME_STORAGE = THEME_STORAGE_KEY
