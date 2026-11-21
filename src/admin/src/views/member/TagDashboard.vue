<template>
  <div class="tag-dashboard">
    <h2>Tag Dashboard</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tagList" border style="margin-top: 20px">
      <el-table-column prop="name" label="Tag Name" />
      <el-table-column prop="count" label="User Count" width="100" />
      <el-table-column prop="color" label="Color" width="100" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const stats = ref([
  { label: 'Total Tags', value: 0 },
  { label: 'TaggedUser', value: 0 },
  { label: 'TodayAdd', value: 0 },
])
const tagList = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/member_tag/dashboard')
    if (res.code === 0) {
      stats.value = res.data?.stats || stats.value
      tagList.value = res.data?.list || []
    }
  } catch (e) {
    // 保持默认值
  }
}

onMounted(loadData)
</script>

<style scoped>
.tag-dashboard { padding: 20px; }
.stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 16px; }
.stat-card { padding: 20px; background: #f5f7fa; border-radius: 8px; text-align: center; }
.stat-value { font-size: 28px; font-weight: 700; color: #303133; }
.stat-label { font-size: 14px; color: #909399; margin-top: 4px; }
</style>
