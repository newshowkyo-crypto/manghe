<template>
  <div class="user-summary">
    <h2>User Balance Summary</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tableData" border style="margin-top: 20px">
      <el-table-column prop="user_id" label="User ID" width="100" />
      <el-table-column prop="nickname" label="Nickname" width="150" />
      <el-table-column prop="total_recharge" label="Total Recharge" width="120" />
      <el-table-column prop="total_draw" label="Total Draw" width="120" />
      <el-table-column prop="total_prize" label="TotalMediumPrize" width="120" />
      <el-table-column prop="balance" label="Balance" width="120" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const stats = ref([
  { label: 'TotalUser', value: 0 },
  { label: 'Total Recharge', value: '¥0' },
  { label: 'Total Draw', value: '¥0' },
  { label: 'TotalMediumPrize', value: '¥0' },
])
const tableData = ref([])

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
