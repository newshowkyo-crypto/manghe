<template>
  <div class="user-summary">
    <h2>余额概览</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tableData" border style="margin-top: 20px">
      <el-table-column prop="user_id" label="会员 ID" width="100" />
      <el-table-column prop="nickname" label="别名" width="150" />
      <el-table-column label="开盒余额" width="140">
        <template #default="{ row }">{{ fmtMoney(row.balance_mx, row.currency_code) }}</template>
      </el-table-column>
      <el-table-column label="可提余额" width="140">
        <template #default="{ row }">{{ fmtMoney(row.prize_cash, row.currency_code) }}</template>
      </el-table-column>
      <el-table-column prop="total_recharge" label="累计充值" width="140" />
      <el-table-column prop="total_draw" label="开盒次数" width="100" />
      <el-table-column prop="total_prize" label="奖品数" width="100" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

// N50：本站口径——两池余额（主单位）与流水汇总；不再读旧表、无 ¥
// 指标名固定用本页的中文：接口返回的是西语标签，后台是中文操作界面——只按顺序取数值
const stats = ref([
  { label: '会员总数', value: 0 },
  { label: '累计充值', value: '—' },
  { label: '累计开盒', value: 0 },
  { label: '已发奖品', value: 0 },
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
      const list = res.data?.stats || []
      stats.value = stats.value.map((s, i) => ({ ...s, value: list[i]?.value ?? s.value }))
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
.stat-label { font-size: 14px; color: var(--el-text-color-secondary); margin-top: 4px; }
</style>
