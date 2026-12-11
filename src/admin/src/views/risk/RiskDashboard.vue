<template>
  <div class="risk-dashboard">
    <h2>风控看板</h2>
    <div class="stats-grid">
      <div class="stat-card danger" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <div class="section">
      <h3>风险告警</h3>
      <el-table :data="alerts" border>
        <el-table-column prop="level" label="级别" width="80">
          <template #default="{ row }">
            <el-tag :type="row.level === 3 ? 'danger' : row.level === 2 ? 'warning' : 'info'">
              {{ ['低', '中', '高'][row.level - 1] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="告警名称" width="200" />
        <el-table-column prop="type" label="类型" width="120" />
        <el-table-column prop="description" label="描述" />
        <el-table-column prop="created_at" label="时间" width="160" />
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const stats = ref([
  { label: '今日拦截', value: 0 },
  { label: '待处理告警', value: 0 },
  { label: '高风险用户', value: 0 },
  { label: '支付风险', value: 0 },
])
const alerts = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/RiskAlert/dashboard')
    if (res.code === 0) {
      // V29：API 返回西语 stat label → 中文映射（后台必须中文）
      const LABEL_ZH = { TodayIntercept: '今日拦截', PendingAlert: '待处理告警', HighRiskUser: '高风险用户', PaymentRisk: '支付风险', 'Alertas pendientes': '待处理告警', 'Bloqueos de hoy': '今日拦截', 'Usuarios de alto riesgo': '高风险用户', 'Riesgo de pago': '支付风险' };
      const incoming = res.data?.stats || [];
      stats.value = incoming.map((s0) => ({ ...s0, label: LABEL_ZH[s0.label] || s0.label }));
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
.stat-card.danger .stat-value { color: var(--el-color-danger); }
.stat-label { font-size: 14px; color: var(--el-text-color-secondary); margin-top: 4px; }
.section { margin-top: 24px; }
.section h3 { margin: 0 0 12px; font-size: 16px; }
</style>
