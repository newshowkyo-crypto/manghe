<template>
  <div class="user-summary">
    <h2>Resumen de saldos</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tableData" border style="margin-top: 20px">
      <el-table-column prop="user_id" label="ID de socio" width="100" />
      <el-table-column prop="nickname" label="Alias" width="150" />
      <el-table-column label="Saldo de aperturas" width="140">
        <template #default="{ row }">{{ fmtMoney(row.balance_mx, row.currency_code) }}</template>
      </el-table-column>
      <el-table-column label="Saldo retirable" width="140">
        <template #default="{ row }">{{ fmtMoney(row.prize_cash, row.currency_code) }}</template>
      </el-table-column>
      <el-table-column prop="total_recharge" label="Recargas acumuladas" width="140" />
      <el-table-column prop="total_draw" label="Aperturas" width="90" />
      <el-table-column prop="total_prize" label="Premios" width="90" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

// N50：本站口径——两池余额（主单位）与流水汇总；不再读旧表、无 ¥
const stats = ref([
  { label: 'Total de socios', value: 0 },
  { label: 'Recargas acumuladas', value: '—' },
  { label: 'Aperturas acumuladas', value: 0 },
  { label: 'Premios entregados', value: 0 },
])
const tableData = ref([])

const fmtMoney = (cents, currency) => {
  if (cents == null) return '—'
  return (currency || 'MXN') + ' ' + (Number(cents) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const loadData = async () => {
  try {
    const res = await api.get('/statistics/user_game_summary')
    if (res.code === 0) {
      stats.value = res.data?.stats || stats.value
      tableData.value = res.data?.list || []
    }
  } catch (e) {
    // 保持默认值
  }
}

onMounted(loadData)
</script>

<style scoped>
.user-summary { padding: 20px; }
.stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 16px; }
.stat-card { padding: 20px; background: #f5f7fa; border-radius: 8px; text-align: center; }
.stat-value { font-size: 24px; font-weight: 700; color: #303133; }
.stat-label { font-size: 14px; color: #909399; margin-top: 4px; }
</style>
