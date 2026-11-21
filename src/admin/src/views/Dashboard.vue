<template>
  <div class="dashboard">
    <h2>Dashboard</h2>
    <el-row :gutter="20">
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Today Orders</template>
          <div class="stat-value">{{ stats.todayOrders }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Today Revenue</template>
          <div class="stat-value">{{ formatMoney(stats.todayIncome) }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Registered Users</template>
          <div class="stat-value">{{ stats.userCount }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Online Blind Boxes</template>
          <div class="stat-value">{{ stats.boxCount }}</div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>TotalOrder</template>
          <div class="stat-value">{{ stats.totalOrders }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>TotalMediumPrize</template>
          <div class="stat-value">{{ stats.totalPrize }}</div>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top: 20px">
      <template #header>SystemInfo</template>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="SystemVersion">V1.0.0</el-descriptions-item>
        <el-descriptions-item label="Database">SQLite</el-descriptions-item>
        <el-descriptions-item label="Backend Framework">Node.js + Express</el-descriptions-item>
        <el-descriptions-item label="Frontend Framework">Vue 3 + Element Plus</el-descriptions-item>
      </el-descriptions>
    </el-card>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../utils/api'

const stats = ref({
  todayOrders: 0,
  todayIncome: 0,
  userCount: 0,
  boxCount: 0,
  totalOrders: 0,
  totalPrize: 0,
})

const formatMoney = (val) => {
  if (!val) return '¥0.00'
  return '¥' + (Number(val) / 100).toFixed(2)
}

onMounted(async () => {
  try {
    const res = await api.get('/dashboard/stats')
    if (res.code === 200) {
      stats.value = res.data
    }
  } catch (e) {
    // 保持默认值
  }
})
</script>

<style scoped>
.dashboard h2 { margin-bottom: 20px; }
.stat-value { font-size: 24px; font-weight: bold; color: #409eff; }
</style>
