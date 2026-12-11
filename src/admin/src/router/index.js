import { createRouter, createWebHistory } from 'vue-router'
import { h, resolveComponent } from 'vue'
import PAGES from '../registry/pages.js'
const registeredViews=import.meta.glob('../views/**/*.vue')
// L49：缺页/旧 chunk 不再炸整站——注册表指向不存在的视图或部署后 chunk 哈希更替（缓存旧 chunk 404）
// 页面资源加载失败时显示提示，保留后台导航。
function viewFallback(view, stale){
  return { name:'view-fallback', render: () => h('div', { style: 'padding:24px' }, [
    h('h2', {}, '页面不可用'),
    h('p', {}, stale
      ? '暂时无法加载页面，请刷新后重试。'
      : '此页面暂不可用，请联系管理员。'),
  ]) }
}
function customView(page){
  const loader=registeredViews[`../views/${page.component}.vue`]
  if(!loader)return viewFallback(page.component, false)
  return async () => {
    try { return await loader() } catch { return viewFallback(page.component, true) }
  }
}

// 注册表之外的地址：给出可读的「页面不存在」并保留后台导航（原先是一整块空白）
const notFoundView = { render: () => {
  const Result = resolveComponent('el-result')
  const Button = resolveComponent('el-button')
  return h(Result, { icon: 'warning', title: '页面不存在', subTitle: '地址可能有误，或者这个页面已经下线。' }, {
    extra: () => h(Button, { type: 'primary', onClick: () => router.push('/mx/launch_center') }, () => '回到运营首页'),
  })
} }

// 自动生成路由
const routes = [
  { path: '/login', name: 'login', component: () => import('../views/Login.vue') },
  {
    path: '/',
    component: () => import('../layouts/MainLayout.vue'),
    children: [{path:'',redirect:'/mx/launch_center'},...PAGES.map(p => ({
      path: p.path.replace(/^\//, ''),
      name: p.path.replace(/[^a-zA-Z0-9]/g, '_'),
      component: (p.type==='custom' || p.type==='dashboard') && p.component?customView(p):()=>import('../components/CrudEngine.vue'),
      meta: { page: p }
    })),
    // 兜底必须排在最后
    { path: '/:pathMatch(.*)*', name: 'not-found', component: notFoundView }]
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('admin_token')
  if (to.name !== 'login' && !token) {
    next({ name: 'login' })
  } else {
    next()
  }
})

// 浏览器标签页标题跟随当前页面，多个标签页打开后台时能分清
router.afterEach((to) => {
  const name = to.name === 'not-found' ? '页面不存在' : to.name === 'login' ? '登录' : to.meta.page?.name
  document.title = name ? `${name} · 盲盒运营后台` : '盲盒运营后台'
})

export default router
