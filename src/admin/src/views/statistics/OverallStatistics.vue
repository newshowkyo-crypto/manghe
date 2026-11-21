<template>
  <div class="overall-stats">
    <h2>Platform Statistics</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tableData" border style="margin-top: 20px">
      <el-table-column prop="date" label="Date" width="120" />
      <el-table-column prop="box_count" label="Blind Boxes" width="100" />
      <el-table-column prop="order_count" label="Orders" width="100" />
      <el-table-column prop="total_amount" label="TotalAmount" width="120" />
      <el-table-column prop="prize_amount" label="PrizeAmount" width="120" />
      <el-table-column prop="profit" label="Profit" width="120" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const stats = ref([
  { label: 'Today Orders', value: 0 },
  { label: 'TodayPrize', value: '¥0' },
  { label: 'TodayProfit', value: '¥0' },
  { label: 'TotalOrder', value: 0 },
  { label: 'TotalPrize', value: '¥0' },
  { label: 'TotalProfit', value: '¥0' },
])
const tableData = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/statistics/overall')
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
.overall-stats { padding: 20px; }
.stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 16px; }
.stat-card { padding: 20px; background: #f5f7fa; border-radius: 8px; text-align: center; }
.stat-value { font-size: 24px; font-weight: 700; color: #303133; }
.stat-label { font-size: 14px; color: #909399; margin-top: 4px; }
</style>
