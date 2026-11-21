/**
 * 防抖工具函数
 * 在事件触发后等待指定时间再执行，如果期间再次触发则重新计时
 */

/**
 * 防抖函数
 * @param {Function} fn - 需要防抖的函数
 * @param {number} delay - 延迟时间（毫秒）
 * @returns {Function} 防抖后的函数
 */
export function debounce(fn, delay = 300) {
  let timer = null;
  return function (...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      fn.apply(this, args);
      timer = null;
    }, delay);
  };
}

/**
 * 节流函数
 * 在指定时间内只执行一次，期间忽略后续调用
 * @param {Function} fn - 需要节流的函数
 * @param {number} delay - 间隔时间（毫秒）
 * @returns {Function} 节流后的函数
 */
export function throttle(fn, delay = 300) {
  let lastTime = 0;
  return function (...args) {
    const now = Date.now();
    if (now - lastTime >= delay) {
      fn.apply(this, args);
      lastTime = now;
    }
  };
}

/**
 * 带取消功能的防抖函数
 * @param {Function} fn - 需要防抖的函数
 * @param {number} delay - 延迟时间（毫秒）
 * @returns {Object} 包含防抖函数和取消函数的对象
 */
export function debounceCancelable(fn, delay = 300) {
  let timer = null;
  
  function debounced(...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      fn.apply(this, args);
      timer = null;
    }, delay);
  }
  
  function cancel() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }
  
  return { debounced, cancel };
}

/**
 * 带取消功能的节流函数
 * @param {Function} fn - 需要节流的函数
 * @param {number} delay - 间隔时间（毫秒）
 * @returns {Object} 包含节流函数和取消函数的对象
 */
export function throttleCancelable(fn, delay = 300) {
  let lastTime = 0;
  let timer = null;
  
  function throttled(...args) {
    const now = Date.now();
    const remaining = delay - (now - lastTime);
    
    if (remaining <= 0) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      fn.apply(this, args);
      lastTime = now;
    } else if (!timer) {
      timer = setTimeout(() => {
        fn.apply(this, args);
        lastTime = Date.now();
        timer = null;
      }, remaining);
    }
  }
  
  function cancel() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }
  
  return { throttled, cancel };
}
