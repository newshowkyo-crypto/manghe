<template>
  <div class="overall-stats">
    <h2>Estadísticas de la plataforma</h2>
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
const stats = ref([
  { label: 'Aperturas de hoy', value: 0 },
  { label: 'Premios de hoy', value: 0 },
  { label: 'Recargas de hoy', value: '—' },
  { label: 'Aperturas totales', value: 0 },
  { label: 'Premios totales', value: 0 },
  { label: 'Reciclajes acumulados', value: '—' },
])

const loadData = async () => {
  try {
    const res = await api.get('/statistics/overall')
    if (res.code === 0) {
      stats.value = res.data?.stats || stats.value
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
