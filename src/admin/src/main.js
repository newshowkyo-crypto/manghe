import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import zhLocale from 'element-plus/es/locale/lang/zh-cn.mjs' // U31：后台运行时固定简体中文
import './styles/ux-optimizations.css'
import './styles/theme.css' // 可读性主题（语义色与次要文字的对比度）；必须排在上面两份样式之后
import App from './App.vue'
import router from './router'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.use(ElementPlus, { locale: zhLocale })

// 图标按需（上线前体积优化）：不再把全部图标全量注册成全局组件。全站图标都由使用它的页面
// 从 @element-plus/icons-vue 显式 import（原先唯一靠全局注册的是主框架的两个图标，已改为显式 import）。
// 新页面用图标请照此显式 import；漏了的话开发模式下控制台会有「Failed to resolve component」告警。

app.mount('#app')
