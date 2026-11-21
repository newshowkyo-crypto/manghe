<template>
  <div class="risk-dashboard">
    <h2>Risk Control Dashboard</h2>
    <div class="stats-grid">
      <div class="stat-card danger" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <div class="section">
      <h3>Risk Alert</h3>
      <el-table :data="alerts" border>
        <el-table-column prop="level" label="Level" width="80">
          <template #default="{ row }">
            <el-tag :type="row.level === 3 ? 'danger' : row.level === 2 ? 'warning' : 'info'">
              {{ ['Low', 'Medium', 'High'][row.level - 1] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="AlertName" width="200" />
        <el-table-column prop="type" label="Type" width="120" />
        <el-table-column prop="description" label="Description" />
        <el-table-column prop="created_at" label="Time" width="160" />
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const stats = ref([
  { label: 'TodayIntercept', value: 0 },
  { label: 'PendingAlert', value: 0 },
  { label: 'HighRiskUser', value: 0 },
  { label: 'PaymentRisk', value: 0 },
])
const alerts = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/RiskAlert/dashboard')
    if (res.code === 0) {
      stats.value = res.data?.stats || stats.value
      alerts.value = res.data?.list || []
    }
  } catch (e) {
    // 保持默认值
  }
}

onMounted(loadData)
</script>

<style scoped>
.risk-dashboard { padding: 20px; }
.stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 16px; }
.stat-card { padding: 20px; background: #f5f7fa; border-radius: 8px; text-align: center; }
.stat-card.danger { background: #fef0f0; }
.stat-value { font-size: 28px; font-weight: 700; color: #303133; }
.stat-card.danger .stat-value { color: #f56c6c; }
.stat-label { font-size: 14px; color: #909399; margin-top: 4px; }
.section { margin-top: 24px; }
.section h3 { margin: 0 0 12px; font-size: 16px; }
</style>
