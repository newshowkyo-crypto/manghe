/**
 * 动画配置模块
 * 5种动画：fadeInUp、fadeIn、popIn、shimmer、floatUp
 * 支持持久化、降级、结果一致
 */

const ANIMATION_STORAGE_KEY = 'v6_animations'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * 动画配置
 */
export const ANIMATIONS = {
  fadeInUp: {
    name: 'fadeInUp',
    duration: 360,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    fillMode: 'both',
    description: 'fade-in-up',
    descriptionEn: 'Fade in from bottom',
  },
  fadeIn: {
    name: 'fadeIn',
    duration: 280,
    easing: 'ease',
    fillMode: 'both',
    description: 'fade-in',
    descriptionEn: 'Fade in',
  },
  popIn: {
    name: 'popIn',
    duration: 400,
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    fillMode: 'both',
    description: 'pop-in',
    descriptionEn: 'Pop in',
  },
  shimmer: {
    name: 'shimmer',
    duration: 1400,
    easing: 'linear',
    fillMode: 'none',
    infinite: true,
    description: 'skeleton-shimmer',
    descriptionEn: 'Skeleton shimmer',
  },
  floatUp: {
    name: 'floatUp',
    duration: 600,
    easing: 'ease-out',
    fillMode: 'both',
    description: 'float-up',
    descriptionEn: 'Float up',
  },
}

/**
 * 获取动画设置
 * @returns {Object} 动画设置
 */
export function getAnimationSettings() {
  try {
    const saved = localStorage.getItem(ANIMATION_STORAGE_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      return { ...getDefaultSettings(), ...parsed }
    }
  } catch (e) { /* ignore */ }
  return getDefaultSettings()
}

/**
 * 获取默认动画设置
 * @returns {Object} 默认设置
 */
function getDefaultSettings() {
  return {
    enabled: true,
    respectSystemPreference: true,
    reducedMotionFallback: 'instant',
    animations: {
      fadeInUp: true,
      fadeIn: true,
      popIn: true,
      shimmer: true,
      floatUp: true,
    },
  }
}

/**
 * 保存动画设置
 * @param {Object} settings - 设置
 */
export function saveAnimationSettings(settings) {
  try {
    localStorage.setItem(ANIMATION_STORAGE_KEY, JSON.stringify(settings))
  } catch (e) { /* ignore */ }
  applyAnimationSettings(settings)
}

/**
 * 应用动画设置到DOM
 * @param {Object} settings - 设置
 */
export function applyAnimationSettings(settings) {
  const root = document.documentElement
  
  if (!settings.enabled) {
    root.setAttribute('data-animations', 'disabled')
  } else {
    root.removeAttribute('data-animations')
  }
  
  if (settings.respectSystemPreference && prefersReducedMotion()) {
    root.setAttribute('data-motion', 'reduced')
  } else {
    root.removeAttribute('data-motion')
  }
  
  // 应用单个动画开关
  for (const [name, enabled] of Object.entries(settings.animations || {})) {
    if (!enabled) {
      root.setAttribute(`data-animation-${name}`, 'disabled')
    } else {
      root.removeAttribute(`data-animation-${name}`)
    }
  }
}

/**
 * 检测系统是否偏好减少动画
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches
  }
  return false
}

/**
 * 初始化动画设置
 */
export function initAnimations() {
  const settings = getAnimationSettings()
  applyAnimationSettings(settings)
  return settings
}

/**
 * 监听系统动画偏好变化
 * @param {Function} callback - 变化回调
 */
export function watchMotionPreference(callback) {
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia(REDUCED_MOTION_QUERY)
    const handler = (e) => {
      const settings = getAnimationSettings()
      if (settings.respectSystemPreference) {
        applyAnimationSettings(settings)
        if (callback) callback(e.matches)
      }
    }
    if (mq.addEventListener) {
      mq.addEventListener('change', handler)
    } else if (mq.addListener) {
      mq.addListener(handler)
    }
  }
}

/**
 * 启用所有动画
 */
export function enableAllAnimations() {
  const settings = getAnimationSettings()
  settings.enabled = true
  saveAnimationSettings(settings)
}

/**
 * 禁用所有动画
 */
export function disableAllAnimations() {
  const settings = getAnimationSettings()
  settings.enabled = false
  saveAnimationSettings(settings)
}

/**
 * 切换单个动画
 * @param {string} name - 动画名称
 */
export function toggleAnimation(name) {
  const settings = getAnimationSettings()
  if (settings.animations[name] !== undefined) {
    settings.animations[name] = !settings.animations[name]
    saveAnimationSettings(settings)
  }
}

/**
 * 获取动画CSS类名
 * @param {string} name - 动画名称
 * @returns {string} CSS类名
 */
export function getAnimationClass(name) {
  const settings = getAnimationSettings()
  if (!settings.enabled) return ''
  if (settings.respectSystemPreference && prefersReducedMotion()) return ''
  if (settings.animations[name] === false) return ''
  return `animate-${name}`
}

/**
 * 获取动画持续时间
 * @param {string} name - 动画名称
 * @returns {number} 毫秒
 */
export function getAnimationDuration(name) {
  const anim = ANIMATIONS[name]
  return anim ? anim.duration : 0
}

/**
 * 重置为默认设置
 */
export function resetAnimationSettings() {
  try {
    localStorage.removeItem(ANIMATION_STORAGE_KEY)
  } catch (e) { /* ignore */ }
  const settings = getDefaultSettings()
  applyAnimationSettings(settings)
  return settings
}

/**
 * 检查动画是否可用
 * @param {string} name - 动画名称
 * @returns {boolean}
 */
export function isAnimationAvailable(name) {
  const settings = getAnimationSettings()
  if (!settings.enabled) return false
  if (settings.respectSystemPreference && prefersReducedMotion()) return false
  return settings.animations[name] !== false
}

export const ANIMATION_STORAGE = ANIMATION_STORAGE_KEY
export const REDUCED_MOTION_QUERY_EXPORT = REDUCED_MOTION_QUERY
