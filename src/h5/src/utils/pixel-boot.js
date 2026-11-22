// 落地像素加载器（归因编排 026）：投放系统链接 ?adType=&pixel_ID= → 动态注入对应平台浏览器像素
// 场景：投放系统（归因短链）生成链接带 pixel_ID/adType → 落地页初始化浏览器像素（PageView 等优化信号）；
//       服务端转化回传（CAPI 同 event_id）在 API 侧完成（services/capi，点击级像素优先——与本文件同一 pixel_ID）
// 支持平台：facebook（fbq）/ tiktok（ttq）；adType 缺省或未知平台 → 不注入（服务端 CAPI 仍按配置工作）
// 会话级幂等：同 pixel 只初始化一次（防止 SPA 路由二次挂载重复注入）

function loadScript(src, onload) {
  const s = document.createElement('script')
  s.async = true
  s.src = src
  if (onload) s.onload = onload
  document.head.appendChild(s)
}

function initFacebookPixel(pixelId) {
  if (window.fbq) return // 已初始化（SDK 去重）
  /* eslint-disable */
  !function (f, b, e, v) { if (f.fbq) return; const n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; }(window, document, 'script')
  /* eslint-enable */
  loadScript('https://connect.facebook.net/en_US/fbevents.js')
  window.fbq('init', pixelId)
  window.fbq('track', 'PageView')
}

function initTiktokPixel(pixelId) {
  if (window.ttq) return
  // TikTok Pixel（官方 snippet 的等价简化版：队列 stub + 动态加载 events.js）
  const ttq = (window.ttq = [])
  ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie']
  ttq.setAndDefer = function (obj, m) { obj[m] = function () { obj.push([m].concat(Array.prototype.slice.call(arguments, 0))) } }
  for (let i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i])
  ttq.load = function (id) {
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + encodeURIComponent(id) + '&lib=ttq'
    loadScript(url)
  }
  ttq.load(pixelId)
  ttq.page()
}

/** 入口：main.js 挂载前调用一次。读当前 URL query（storeclick 302 已透传 pixel_ID/adType） */
export function initLandingPixel() {
  try {
    const q = new URLSearchParams(window.location.search)
    const pixelId = q.get('pixel_ID') || q.get('pixel_id') || ''
    const adType = String(q.get('adType') || q.get('adtype') || '').toLowerCase()
    if (!pixelId || !adType) return { injected: false, reason: 'no pixel_ID/adType' }
    if (adType === 'facebook' || adType === 'fb' || adType === 'meta') { initFacebookPixel(pixelId); return { injected: true, platform: 'facebook' } }
    if (adType === 'tiktok' || adType === 'tt') { initTiktokPixel(pixelId); return { injected: true, platform: 'tiktok' } }
    return { injected: false, reason: 'unknown adType: ' + adType }
  } catch (e) {
    return { injected: false, reason: String(e && e.message) }
  }
}
