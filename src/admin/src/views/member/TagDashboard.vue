<template>
  <div class="tag-dashboard">
    <h2>标签看板</h2>
    <div class="stats-grid">
      <div class="stat-card" v-for="s in stats" :key="s.label">
        <div class="stat-value">{{ s.value }}</div>
        <div class="stat-label">{{ s.label }}</div>
      </div>
    </div>
    <el-table :data="tagList" border style="margin-top: 20px">
      <el-table-column prop="name" label="标签名称" />
      <el-table-column prop="count" label="用户数" width="100" />
      <el-table-column prop="color" label="颜色" width="100" />
    </el-table>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

// 指标名固定用本页的中文：接口返回的是西语标签，后台是中文操作界面——只按顺序取数值
const stats = ref([
  { label: '标签总数', value: 0 },
  { label: '已打标用户', value: 0 },
  { label: '今日新增', value: 0 },
])
const tagList = ref([])

const loadData = async () => {
  try {
    const res = await api.get('/member_tag/dashboard')
    if (res.code === 0) {
      const list = res.data?.stats || []
      stats.value = stats.value.map((s, i) => ({ ...s, value: list[i]?.value ?? s.value }))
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
.stat-label { font-size: 14px; color: var(--el-text-color-secondary); margin-top: 4px; }
</style>
