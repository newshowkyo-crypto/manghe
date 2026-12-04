<template>
  <el-container class="main-layout">
    <el-aside width="220px" class="sidebar">
      <div class="logo">Caja MX Admin</div>
      <el-menu :default-active="$route.path" router>
        <el-menu-item index="/">
          <el-icon><DataBoard /></el-icon>
          <span>Inicio</span>
        </el-menu-item>
        <el-sub-menu v-for="(pages, module) in modules" :key="module" :index="module">
          <template #title>
            <el-icon><Folder /></el-icon>
            <span>{{ module }}</span>
          </template>
          <el-menu-item
            v-for="p in pages"
            :key="p.path"
            :index="p.path"
          >
            {{ p.name }}
          </el-menu-item>
        </el-sub-menu>
      </el-menu>
    </el-aside>
    
    <el-container>
      <el-header class="topbar">
        <span>{{ adminUser?.nickname || adminUser?.username || 'Admin' }}</span>
        <el-button text @click="pwdVisible = true">Cambiar contraseña</el-button>
        <el-button text @click="handleLogout">Cerrar sesión</el-button>
      </el-header>
      <el-main>
        <CrudEngine v-if="isCrudPage" :key="$route.path" :page="currentPage" />
        <router-view :key="$route.path" v-else />
      </el-main>
    </el-container>

    <el-dialog v-model="pwdVisible" title="Cambiar contraseña" width="420px" :close-on-click-modal="false">
      <el-form label-width="160px">
        <el-form-item label="Contraseña actual"><el-input v-model="pwdForm.old_password" type="password" show-password /></el-form-item>
        <el-form-item label="Nueva contraseña"><el-input v-model="pwdForm.new_password" type="password" show-password placeholder="Mín. 8 caracteres" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="pwdVisible = false">Cancelar</el-button>
        <el-button type="primary" :loading="pwdSaving" @click="changePassword">Guardar</el-button>
      </template>
    </el-dialog>
  </el-container>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { MODULES, PAGES } from '../registry/pages.js'
import CrudEngine from '../components/CrudEngine.vue'
import api from '../utils/api'

const router = useRouter()
const route = useRoute()

const pwdVisible = ref(false)
const pwdSaving = ref(false)
const pwdForm = ref({ old_password: '', new_password: '' })
const permissionView = ref({ all: true, resources: {} })

const changePassword = async () => {
  if (!pwdForm.value.old_password || pwdForm.value.new_password.length < 8) {
    ElMessage.warning('La nueva contraseña debe tener al menos 8 caracteres')
    return
  }
  pwdSaving.value = true
  try {
    await api.post('/password/change', pwdForm.value)
    // 成功后现有会话已失效（session_version+1）：带新令牌回登录页重新登录
    localStorage.removeItem('admin_token')
    localStorage.removeItem('admin_user')
    pwdVisible.value = false
    ElMessage.success('Contraseña actualizada. Inicia sesión de nuevo.')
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
    const module = p.path === '/mx/launch_center' ? 'Operación diaria' : 'Trabajo diario'
    if (!m[module]) m[module] = []
    m[module].push(p)
  }
  delete m['Home']
  delete m['Inicio']
  const advanced = PAGES.filter((p) => canSee(p) && (p.advanced || (!dailyPaths.has(p.path) && p.path !== '/dashboard')))
  if (advanced.length) m['Configuración avanzada'] = advanced
  return m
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
})
</script>

<style scoped>
.main-layout { min-height: 100vh; }
.sidebar { background: #304156; }
.logo { height: 60px; line-height: 60px; text-align: center; color: #fff; font-size: 16px; font-weight: bold; }
.sidebar :deep(.el-menu) { border: none; }
.topbar { background: #fff; display: flex; align-items: center; justify-content: flex-end; gap: 15px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
</style>
