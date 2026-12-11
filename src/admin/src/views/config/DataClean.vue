<template>
  <div class="data-clean">
    <div class="page-header">
      <h2>数据清理</h2>
      <p class="subtitle">清理过期日志、缓存与临时文件</p>
    </div>

    <div class="clean-grid">
      <div class="clean-card" v-for="item in cleanItems" :key="item.key">
        <div class="clean-info">
          <div class="clean-name">{{ item.name }}</div>
          <div class="clean-desc">{{ item.desc }}</div>
          <div class="clean-count">当前记录：{{ item.count }} 条</div>
        </div>
        <el-button type="danger" @click="handleClean(item)">清理</el-button>
      </div>
    </div>

    <div class="section">
      <h3>清理日志</h3>
      <el-table :data="logs" border>
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="action" label="操作" width="150" />
        <el-table-column prop="target" label="目标" width="200" />
        <el-table-column prop="count" label="清理数量" width="100" />
        <el-table-column prop="created_at" label="时间" width="160" />
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'

const cleanItems = ref([
  { key: 'login_log', name: '登录日志', desc: '清理 30 天前的登录记录', count: 0 },
  { key: 'operation_log', name: '操作日志', desc: '清理 90 天前的操作记录', count: 0 },
  { key: 'draw_audit', name: '开奖审计', desc: '清理 180 天前的开奖记录', count: 0 },
  { key: 'money_log', name: '资金日志', desc: '清理 365 天前的资金记录', count: 0 },
  { key: 'cache', name: '系统缓存', desc: '清理全部缓存文件', count: 0 },
  { key: 'temp', name: '临时文件', desc: '清理上传临时文件', count: 0 },
])

const logs = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/data_clean/list')
    if (res.code === 200 && res.data) {
      // X07（LOOP-X）：本地中文表为显示事实源（G-61 后台 API 零中文 + U31 后台中文双契约）；API 仅回填 count
      const apiItems = res.data.items || []
      cleanItems.value = cleanItems.value.map((local) => {
        const remote = apiItems.find((r) => r.key === local.key)
        return remote ? { ...local, count: remote.count } : local
      })
      logs.value = res.data.logs || []
    }
  } catch (e) {
    ElMessage.error('加载失败：' + e.message)
  }
}

const handleClean = async (item) => {
  try {
    await ElMessageBox.confirm(`确认清理「${item.name}」？此操作不可恢复`, '警告', { type: 'warning' })
    const res = await api.post('/data_clean/execute', { key: item.key })
    ElMessage.success(res.msg || '清理完成')
    loadData()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('清理失败：' + e.message)
  }
}

onMounted(loadData)
</script>

<style scoped>
.data-clean { padding: 20px; }
.page-header { margin-bottom: 20px; }
.page-header h2 { margin: 0 0 4px; font-size: 20px; }
.subtitle { color: var(--el-text-color-secondary); font-size: 14px; margin: 0; }
.clean-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; margin-bottom: 24px; }
.clean-card { display: flex; justify-content: space-between; align-items: center; padding: 16px; border: 1px solid #ebeef5; border-radius: 8px; }
.clean-name { font-weight: 600; margin-bottom: 4px; }
.clean-desc { font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 8px; }
.clean-count { font-size: 12px; color: #606266; }
.section { margin-top: 24px; }
.section h3 { margin: 0 0 12px; font-size: 16px; }
</style>
