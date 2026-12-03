import { createRouter, createWebHistory } from 'vue-router'
import { h } from 'vue'
import PAGES from '../registry/pages.js'
const registeredViews=import.meta.glob('../views/**/*.vue')
// L49：缺页/旧 chunk 不再炸整站——注册表指向不存在的视图或部署后 chunk 哈希更替（缓存旧 chunk 404）
// 一律渲染可读占位页（西语），绝不在模块加载期 throw「Missing registered admin view」（G-84：白屏即事故）。
function viewFallback(view, stale){
  return { name:'view-fallback', render: () => h('div', { style: 'padding:24px' }, [
    h('h2', {}, 'Vista no disponible'),
    h('p', {}, stale
      ? `El recurso de «${view}» cambió en el servidor (chunk obsoleto tras una actualización). Recarga la página (F5) para cargar la versión nueva.`
      : `La vista registrada «${view}» no existe en el paquete del admin. Revisa registry/pages.js y reconstruye el proyecto.`),
  ]) }
}
function customView(page){
  const loader=registeredViews[`../views/${page.component}.vue`]
  if(!loader)return viewFallback(page.component, false)
  return async () => {
    try { return await loader() } catch { return viewFallback(page.component, true) }
  }
}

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
    }))]
  }
]

const router = createRouter({
  history: createWebHistory(),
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

export default router
