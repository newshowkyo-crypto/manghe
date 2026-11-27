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
        <el-button text @click="handleLogout">Cerrar sesión</el-button>
      </el-header>
      <el-main>
        <CrudEngine v-if="isCrudPage" :key="$route.path" :page="currentPage" />
        <router-view :key="$route.path" v-else />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { MODULES, PAGES } from '../registry/pages.js'
import CrudEngine from '../components/CrudEngine.vue'

const router = useRouter()
const route = useRoute()

const modules = computed(() => {
  // 排除Home
  const m = { ...MODULES }
  delete m['Home']
  delete m['Inicio']
  return m
})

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
</script>

<style scoped>
.main-layout { min-height: 100vh; }
.sidebar { background: #304156; }
.logo { height: 60px; line-height: 60px; text-align: center; color: #fff; font-size: 16px; font-weight: bold; }
.sidebar :deep(.el-menu) { border: none; }
.topbar { background: #fff; display: flex; align-items: center; justify-content: flex-end; gap: 15px; box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
</style>
