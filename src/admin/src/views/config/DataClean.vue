<template>
  <div class="data-clean">
    <div class="page-header">
      <h2>数据清理</h2>
      <p class="subtitle">按保留期删除过期日志与审计记录，删除后无法恢复；每次清理都记入操作日志</p>
    </div>

    <div v-if="loadError" class="load-error">
      <span>可清理数量加载失败</span>
      <el-button size="small" @click="loadData">重新加载</el-button>
    </div>

    <div class="clean-grid">
      <div class="clean-card" v-for="item in cleanItems" :key="item.key">
        <div class="clean-info">
          <div class="clean-name">{{ item.name }}</div>
          <div class="clean-desc">{{ item.desc }}</div>
          <div class="clean-count" :class="{ none: !item.count }">{{ item.count > 0 ? `可清理 ${item.count} 条` : '没有可清理的记录' }}</div>
        </div>
        <el-button type="danger" plain :disabled="!item.count" :loading="cleaning === item.key" @click="handleClean(item)">清理</el-button>
      </div>
    </div>

    <div class="section">
      <h3>清理日志</h3>
      <el-table v-if="logs.length" :data="logs" border stripe>
        <el-table-column prop="created_at" label="时间" width="170" />
        <el-table-column label="清理项" min-width="120">
          <template #default="{ row }">{{ LABELS[row.resource]?.name || row.resource || '—' }}</template>
        </el-table-column>
        <el-table-column label="删除数量" width="100">
          <template #default="{ row }">{{ deletedOf(row) }}</template>
        </el-table-column>
        <el-table-column label="操作人" min-width="130">
          <template #default="{ row }">{{ row.admin_username || '—' }}</template>
        </el-table-column>
        <el-table-column label="来源 IP" width="150">
          <template #default="{ row }">{{ row.ip || '—' }}</template>
        </el-table-column>
      </el-table>
      <el-empty v-else description="还没有清理记录" :image-size="60" />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../../utils/api'

// 与接口 /admin/data_clean 的条目一一对应。名称与说明以这张中文表为准（后台接口不返回中文），
// 条目本身跟随接口返回：接口新增或下线一类，这里同步变化。
const LABELS = {
  login_log: { name: '登录日志', desc: '30 天前的管理员登录记录' },
  operation_log: { name: '操作日志', desc: '90 天前的后台操作记录' },
  draw_audit: { name: '开奖审计', desc: '180 天前的开奖审计记录', guarded: true },
  money_log: { name: '资金日志', desc: '一年前已结清的资金流水', guarded: true },
  risk_alert: { name: '风险告警', desc: '30 天前已读的风险告警' },
  security_protect_log: { name: '安全日志', desc: '90 天前的安全拦截记录' },
}

const cleanItems = ref([])
const logs = ref([])
const loadError = ref(false)
const cleaning = ref(null)

const deletedOf = (row) => {
  try {
    const n = JSON.parse(row.details || '{}')?.details?.deleted
    return n == null ? '—' : n
  } catch (e) { return '—' }
}

const loadData = async () => {
  loadError.value = false
  try {
    const res = await api.get('/data_clean/list')
    const local = (key) => LABELS[key] || {}
    cleanItems.value = (res.data?.items || []).map((r) => ({
      key: r.key,
      name: local(r.key).name || r.name,
      desc: local(r.key).desc || r.desc,
      guarded: !!local(r.key).guarded,
      count: Number(r.count) || 0,
    }))
    logs.value = res.data?.logs || []
  } catch (e) {
    // 原因由请求层提示
    loadError.value = true
  }
}

const handleClean = async (item) => {
  const what = `将永久删除「${item.name}」里 ${item.count} 条过期记录，删除后无法恢复。`
  try {
    if (item.guarded) {
      // 资金与开奖相关的记录删了就没有对账依据，要求手动输入确认
      await ElMessageBox.prompt(what + '请输入「清理」两个字确认。', '确认清理', {
        type: 'warning',
        confirmButtonText: '删除',
        confirmButtonClass: 'el-button--danger',
        inputPattern: /^清理$/,
        inputErrorMessage: '请输入「清理」两个字',
      })
    } else {
      await ElMessageBox.confirm(what, '确认清理', {
        type: 'warning',
        confirmButtonText: '删除',
        confirmButtonClass: 'el-button--danger',
      })
    }
  } catch (e) { return }
  cleaning.value = item.key
  try {
    const res = await api.post('/data_clean/execute', { key: item.key })
    ElMessage.success(`已清理 ${res.data?.deleted ?? 0} 条记录`)
    await loadData()
  } catch (e) { /* 原因由请求层提示 */ }
  cleaning.value = null
}

onMounted(loadData)
</script>

<style scoped>
.data-clean { padding: 20px; }
.page-header { margin-bottom: 20px; }
.page-header h2 { margin: 0 0 4px; font-size: 20px; }
.subtitle { color: var(--el-text-color-secondary); font-size: 14px; margin: 0; }
.load-error { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding: 12px 16px; border-radius: 8px; background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
.clean-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 16px; margin-bottom: 24px; }
.clean-card { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px; border: 1px solid #ebeef5; border-radius: 8px; background: #fff; }
.clean-name { font-weight: 600; margin-bottom: 4px; }
.clean-desc { font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 8px; }
.clean-count { font-size: 12px; color: #606266; }
.clean-count.none { color: var(--el-text-color-placeholder); }
.section { margin-top: 24px; }
.section h3 { margin: 0 0 12px; font-size: 16px; }
</style>
