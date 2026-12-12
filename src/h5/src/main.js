import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { installVant } from './vant-components' // 组件库按需注册（只注册用到的组件；样式仍走下面的全量引入）
import 'vant/lib/index.css'
import App from './App.vue'
import router from './router'
import { i18n, setLocale, ensureBootLocales } from './utils/i18n'
import { initTheme } from './utils/theme'
import { initAnimations } from './utils/animations'
import { initSite } from './utils/sites'
import { initRegionAdapter } from './utils/region-adapter'
import { initLandingPixel } from './utils/pixel-boot'
import currencyPlugin from './utils/currencyPlugin'
import PrizeImage from './components/common/PrizeImage.vue'
import PwaUpdatePrompt from './components/PwaUpdatePrompt.vue'
import PwaInstallPrompt from './components/PwaInstallPrompt.vue'
import './styles/tokens.css'
import './styles/ux-optimizations.css'
import './styles/rtl.css'
import './styles/theme.css'
import './styles/vant-theme.css' // 组件库主题变量覆盖：须在 vant 样式与 theme.css 之后
import './styles/animations.css'

const app = createApp(App)
app.use(createPinia())
installVant(app)
app.use(i18n)
app.use(router)
app.use(currencyPlugin)

// 初始化站点（多站点支持）
const currentSite = initSite()

// 初始化地区适配（地区服务本地适配）
const currentRegion = initRegionAdapter()

// 首屏同步一次文档语言标记
setLocale(i18n.global.locale.value)
// M31：Vant 组件库 locale 与 i18n 同步（picker/dialog/calendar/uploader 不露中文默认按钮）
import { initVantLocale } from './utils/vant-locale'
initVantLocale(i18n.global.locale.value)

// 初始化主题（暗色模式支持）
initTheme()

// 初始化动画配置（减少动画降级支持）
initAnimations()

// 落地像素加载（归因编排 026）：投放系统 ?adType=&pixel_ID= → 动态注入 fb/tt 浏览器像素
initLandingPixel()

app.component('PrizeImage', PrizeImage)

// 注册 PWA 组件
app.component('PwaUpdatePrompt', PwaUpdatePrompt)
app.component('PwaInstallPrompt', PwaInstallPrompt)

// 注册多站点组件

// 注册 Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(
      (registration) => {
        if (registration) console.log('SW registered:', registration.scope)
      },
      (error) => {
        console.log('SW registration failed:', error)
      }
    )
  })
}

// 语言包按需加载：首屏需要的语言包（当前语言 + 回退语言 en-US）就绪后再挂载。
// 首次导航的区域策略守卫可能按国别改写语言，所以等它完成后再做一次就绪检查，
// 保证挂载时对应语言包已加载（不出现英文/兜底文案闪动）。任何一步失败都照常挂载，不阻断页面。
ensureBootLocales()
  .then(() => router.isReady())
  .then(() => ensureBootLocales())
  .catch(() => {})
  .then(() => { app.mount('#app') })
