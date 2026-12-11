<template>
  <div class="overall-stats">
    <h2>平台统计</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

// N50：本站口径（开盒/奖品计数 + 流水金额按来源；金额由后端按币种格式化，无 ¥）
// 指标名固定用本页的中文：接口返回的是西语标签，后台是中文操作界面——只按顺序取数值
const stats = ref([
  { label: '今日开盒', value: 0 },
  { label: '今日奖品', value: 0 },
  { label: '今日充值', value: '—' },
  { label: '累计开盒', value: 0 },
  { label: '累计奖品', value: 0 },
  { label: '累计回收', value: '—' },
])

const loadData = async () => {
  try {
    const res = await api.get('/statistics/overall')
    if (res.code === 0) {
      const list = res.data?.stats || []
      stats.value = stats.value.map((s, i) => ({ ...s, value: list[i]?.value ?? s.value }))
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
.stat-label { font-size: 14px; color: var(--el-text-color-secondary); margin-top: 4px; }
</style>
