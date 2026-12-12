<template>
  <el-container class="main-layout" @keydown.esc="closeMenu">
    <div v-if="menuOpen" class="backdrop" @click="closeMenu" />
    <el-aside ref="sidebar" width="232px" class="sidebar" id="navigation" :class="{ open: menuOpen }">
      <div class="logo">
        盲盒运营后台
        <button ref="closeButton" class="menu-toggle" aria-label="关闭导航" @click="closeMenu"><el-icon><Close /></el-icon></button>
      </div>
      <el-menu :default-active="$route.path" :default-openeds="activeGroups" router @select="closeMenu">
        <el-menu-item index="/">
          <el-icon><DataBoard /></el-icon>
          <span>首页</span>
        </el-menu-item>
        <el-sub-menu v-for="(pages, module) in modules" :key="module" :index="module">
          <template #title>
            <el-icon><Folder /></el-icon>
            <span>{{ module }}</span>
          </template>
          <template v-if="module === '高级设置'">
            <el-menu-item-group v-for="(items, group) in advancedGroups" :key="group" :title="group">
              <el-menu-item v-for="p in items" :key="p.path" :index="p.path">{{ p.name }}</el-menu-item>
            </el-menu-item-group>
          </template>
          <template v-else>
            <el-menu-item v-for="p in pages" :key="p.path" :index="p.path">{{ p.name }}</el-menu-item>
          </template>
        </el-sub-menu>
      </el-menu>
    </el-aside>
    
    <el-container class="workspace" :inert="menuOpen">
      <el-header class="topbar">
        <button ref="openButton" class="menu-toggle" aria-label="打开导航" aria-controls="navigation" :aria-expanded="menuOpen" @click="openMenu">
          <el-icon><Menu /></el-icon>
        </button>
        <strong class="location">{{ currentPage.name || '页面不存在' }}</strong>
        <span class="user">{{ adminUser?.nickname || adminUser?.username || 'Admin' }}</span>
        <el-button text @click="pwdVisible = true">修改密码</el-button>
        <el-button text @click="handleLogout">退出登录</el-button>
      </el-header>
      <el-main>
        <CrudEngine v-if="isCrudPage" :key="$route.path" :page="currentPage" />
        <router-view :key="$route.path" v-else />
      </el-main>
    </el-container>

    <el-dialog v-model="pwdVisible" title="修改密码" width="420px" :close-on-click-modal="false">
      <el-form label-width="160px">
        <el-form-item label="当前密码"><el-input v-model="pwdForm.old_password" type="password" show-password /></el-form-item>
        <el-form-item label="新密码"><el-input v-model="pwdForm.new_password" type="password" show-password placeholder="至少 8 个字符" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="pwdVisible = false">取消</el-button>
        <el-button type="primary" :loading="pwdSaving" @click="changePassword">保存</el-button>
      </template>
    </el-dialog>
  </el-container>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { DataBoard, Folder, Menu, Close } from '@element-plus/icons-vue'
import { MODULES, PAGES } from '../registry/pages.js'
import CrudEngine from '../components/CrudEngine.vue'
import api from '../utils/api'

const router = useRouter()
const route = useRoute()

const menuOpen = ref(false)
const sidebar = ref(null)
const openButton = ref(null)
const closeButton = ref(null)
const narrow = window.matchMedia('(max-width: 900px)')

function revealCurrentItem() {
  sidebar.value?.$el.querySelector('.el-menu-item.is-active')?.scrollIntoView({ block: 'nearest' })
}

function openMenu() {
  menuOpen.value = true
  nextTick(() => {
    closeButton.value?.focus()
    revealCurrentItem()
  })
}

function closeMenu() {
  if (!menuOpen.value) return
  menuOpen.value = false
  nextTick(() => openButton.value?.focus())
}

watch(() => route.path, () => {
  closeMenu()
  nextTick(revealCurrentItem)
})
onMounted(() => narrow.addEventListener('change', closeMenu))
onUnmounted(() => narrow.removeEventListener('change', closeMenu))

const pwdVisible = ref(false)
const pwdSaving = ref(false)
const pwdForm = ref({ old_password: '', new_password: '' })
const permissionView = ref({ all: true, resources: {} })

const changePassword = async () => {
  if (!pwdForm.value.old_password || pwdForm.value.new_password.length < 8) {
    ElMessage.warning('新密码至少需要 8 个字符')
    return
  }
  pwdSaving.value = true
  try {
    await api.post('/password/change', pwdForm.value)
    // 成功后现有会话已失效（session_version+1）：带新令牌回登录页重新登录
    localStorage.removeItem('admin_token')
    localStorage.removeItem('admin_user')
    pwdVisible.value = false
    ElMessage.success('密码已更新，请重新登录')
    router.push('/login')
  } catch (e) { /* interceptor */ }
  pwdSaving.value = false
}

const modules = computed(() => {
  const m = {}
  const dailyPaths = new Set([
    '/mx/launch_center',
    '/mx/credentials',
    '/mx/shipping_desk',
    '/mx/cashout_review',
    '/mx/kyc_review',
    '/mx/digital_codes',
    '/mx/opens',
    '/mx/payments',
    '/mx/wallet_ledger',
  ])
  for (const p of PAGES) {
    if (!canSee(p)) continue
    if (p.advanced || (!dailyPaths.has(p.path) && p.path !== '/dashboard')) continue
    const module = p.path === '/mx/launch_center' ? '日常运营' : '日常工作'
    if (!m[module]) m[module] = []
    m[module].push(p)
  }
  delete m['Home']
  delete m['Inicio']
  const advanced = PAGES.filter((p) => canSee(p) && (p.advanced || (!dailyPaths.has(p.path) && p.path !== '/dashboard')))
  if (advanced.length) m['高级设置'] = advanced
  return m
})

const activeGroups = computed(() => Object.keys(modules.value).filter(name =>
  modules.value[name].some(page => page.path === route.path)
))

// 仅对已通过菜单权限筛选的页面做视觉分组。
const advancedGroups = computed(() => {
  const groups = {}
  for (const page of modules.value['高级设置'] || []) {
    const name = page.module || '其他'
    if (!groups[name]) groups[name] = []
    groups[name].push(page)
  }
  return groups
})

function permissionResource(page) {
  if (page.path === '/mx/config_center' || page.path === '/mx/credentials') return 'config_center'
  if (page.path === '/mx/ops_center') return 'config_center'
  if (page.path === '/mx/launch_center') return 'dashboard'
  return page.table || page.permissionResource || null
}

function canSee(page) {
  if (permissionView.value.all || page.path === '/mx/launch_center' || page.path === '/mx/credentials') return true
  const resource = permissionResource(page)
  if (!resource) return true
  const actions = permissionView.value.resources[resource] || []
  return actions.includes('list') || actions.includes('detail') || actions.includes('*')
}

const currentPage = computed(() => {
  return PAGES.find(p => p.path === route.path) || {}
})

const isCrudPage = computed(() => {
  const p = currentPage.value
  return p.type === 'crud' || p.type === 'config'
})

const adminUser = computed(() => {
  try { return JSON.parse(localStorage.getItem('admin_user')) } catch (e) { return null }
})

const handleLogout = () => {
  localStorage.removeItem('admin_token')
  localStorage.removeItem('admin_user')
  router.push('/login')
}

onMounted(async () => {
  try {
    const r = await api.get('/me/permissions')
    permissionView.value = r.data || permissionView.value
  } catch { /* backend remains the authorization boundary */ }
  nextTick(revealCurrentItem)
})
</script>

<style scoped>
.main-layout { height: 100vh; height: 100dvh; }
.sidebar { background: #fff; border-right: 1px solid var(--el-border-color-lighter); display: flex; flex-direction: column; }
.sidebar > :deep(.el-menu) {
  --el-menu-item-height: 46px;
  --el-menu-sub-item-height: 40px;
  --el-menu-level-padding: 12px;
  --el-menu-base-level-padding: 14px;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-block: 8px 24px;
}
.sidebar :deep(.el-menu-item-group__title) { color: var(--el-text-color-secondary); font-size: 12px; padding-block: 18px 4px; }
.sidebar :deep(.el-menu-item.is-active) { box-shadow: inset 3px 0 var(--el-text-link); }
.logo, .topbar { display: flex; align-items: center; height: 56px; flex-shrink: 0; }
.logo { background: #304156; color: white; font-size: 17px; font-weight: 600; justify-content: space-between; padding-inline: 22px 10px; }
.workspace { flex-direction: column; min-width: 0; }
.topbar { gap: 12px; background: white; border-bottom: 1px solid var(--el-border-color-lighter); }
.location { margin-right: auto; font-size: 17px; }
.location, .user { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.user { font-size: 14px; color: var(--el-text-color-regular); max-width: 30%; }
.topbar .el-button { margin: 0; padding: 8px; }
.menu-toggle { display: none; }
@media (max-width: 900px) {
  .menu-toggle { display: grid; place-items: center; color: inherit; background: none; border: none; width: 44px; height: 44px; font-size: 19px; flex: none; cursor: pointer; }
  .sidebar { display: none; }
  .sidebar.open { display: flex; position: fixed; inset: 0 auto 0 0; z-index: 2001; }
  .backdrop { position: fixed; inset: 0; z-index: 2000; background: rgb(22 33 48 / .45); }
  .topbar { padding-inline: 4px 8px; gap: 2px; }
  .location { font-size: 15px; }
  .topbar .el-button { height: 44px; padding-inline: 6px; }
}
@media (max-width: 560px) {
  .user { display: none; }
}
</style>
