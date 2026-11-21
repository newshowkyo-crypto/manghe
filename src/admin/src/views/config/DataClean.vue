<template>
  <div class="data-clean">
    <div class="page-header">
      <h2>SystemData Cleanup</h2>
      <p class="subtitle">CleanExpiredLog、CacheandTemporaryData</p>
    </div>

    <div class="clean-grid">
      <div class="clean-card" v-for="item in cleanItems" :key="item.key">
        <div class="clean-info">
          <div class="clean-name">{{ item.name }}</div>
          <div class="clean-desc">{{ item.desc }}</div>
          <div class="clean-count">Current Records: {{ item.count }} items</div>
        </div>
        <el-button type="danger" @click="handleClean(item)">Clean</el-button>
      </div>
    </div>

    <div class="section">
      <h3>CleanLog</h3>
      <el-table :data="logs" border>
        <el-table-column prop="id" label="ID" width="60" />
        <el-table-column prop="action" label="Actions" width="150" />
        <el-table-column prop="target" label="Target" width="200" />
        <el-table-column prop="count" label="CleanQuantity" width="100" />
        <el-table-column prop="created_at" label="Time" width="160" />
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'

const cleanItems = ref([
  { key: 'login_log', name: 'LoginLog', desc: 'Clean30days agoLoginRecords', count: 0 },
  { key: 'operation_log', name: 'ActionsLog', desc: 'Clean90days agoActionsRecords', count: 0 },
  { key: 'draw_audit', name: 'DrawAudit', desc: 'Clean180days agoDrawRecords', count: 0 },
  { key: 'money_log', name: 'FundsLog', desc: 'Clean365days agoFundsRecords', count: 0 },
  { key: 'cache', name: 'SystemCache', desc: 'CleanAllHasCacheFiles', count: 0 },
  { key: 'temp', name: 'Temporary Files', desc: 'CleanUploadTemporary Files', count: 0 },
])

const logs = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/data_clean/list')
    if (res.code === 200 && res.data) {
      cleanItems.value = res.data.items || []
      logs.value = res.data.logs || []
    }
  } catch (e) {
    ElMessage.error('LoadingFailed: ' + e.message)
  }
}

const handleClean = async (item) => {
  try {
    await ElMessageBox.confirm(`ConfirmClean「${item.name}」？ThisActionsIrreversible`, 'Warning', { type: 'warning' })
    const res = await api.post('/data_clean/execute', { key: item.key })
    ElMessage.success(res.msg || 'CleanComplete')
    loadData()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('CleanFailed: ' + e.message)
  }
}

onMounted(loadData)
</script>

<style scoped>
.data-clean { padding: 20px; }
.page-header { margin-bottom: 20px; }
.page-header h2 { margin: 0 0 4px; font-size: 20px; }
.subtitle { color: #909399; font-size: 14px; margin: 0; }
.clean-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; margin-bottom: 24px; }
.clean-card { display: flex; justify-content: space-between; align-items: center; padding: 16px; border: 1px solid #ebeef5; border-radius: 8px; }
.clean-name { font-weight: 600; margin-bottom: 4px; }
.clean-desc { font-size: 12px; color: #909399; margin-bottom: 8px; }
.clean-count { font-size: 12px; color: #606266; }
.section { margin-top: 24px; }
.section h3 { margin: 0 0 12px; font-size: 16px; }
</style>
