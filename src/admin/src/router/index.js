import { createRouter, createWebHistory } from 'vue-router'
import PAGES from '../registry/pages.js'
const registeredViews=import.meta.glob('../views/**/*.vue')
function customView(page){
  const loader=registeredViews[`../views/${page.component}.vue`]
  if(!loader)throw new Error(`Missing registered admin view: ${page.component}`)
  return loader
}

// 自动生成路由
const routes = [
  { path: '/login', name: 'login', component: () => import('../views/Login.vue') },
  {
    path: '/',
    component: () => import('../layouts/MainLayout.vue'),
    children: [{path:'',redirect:'/dashboard'},...PAGES.map(p => ({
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
