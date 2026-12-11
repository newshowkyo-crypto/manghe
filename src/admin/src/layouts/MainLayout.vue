<template>
  <el-container class="main-layout">
    <el-aside width="220px" class="sidebar">
      <div class="logo">盲盒运营后台</div>
      <el-menu :default-active="$route.path" router>
        <el-menu-item index="/">
          <el-icon><DataBoard /></el-icon>
          <span>首页</span>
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
import { computed, ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { DataBoard, Folder } from '@element-plus/icons-vue'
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
.main-layout { height: 100vh; }
/* X03（LOOP-X）：侧栏固定为视口高度，菜单独立滚动——修复 aside 被内容撑高（X02 实测 scrollHeight 1072 > 视口 587）
   导致靠下菜单落在视口外、坐标点击不命中的缺陷 */
.sidebar { background: #304156; height: 100vh; overflow: hidden; display: flex; flex-direction: column; }
.sidebar :deep(.el-menu) { border: none; overflow-y: auto; flex: 1; }
.logo { height: 60px; line-height: 60px; text-align: center; color: #fff; font-size: 16px; font-weight: bold; flex-shrink: 0; }
.topbar { background: #fff; display: flex; align-items: center; justify-content: flex-end; gap: 15px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
/* 主内容区独立滚动（侧栏固定后 el-main 需要自己的滚动容器） */
.main-layout :deep(.el-main) { overflow-y: auto; }
</style>
