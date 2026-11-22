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

    <!-- H04：可视化（echarts 趋势 + 国别饼图） -->
    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="14">
        <el-card shadow="hover">
          <template #header>Tendencia 7 días（Recarga / Registro / Apertura）</template>
          <div ref="trendChart" style="height: 320px" />
        </el-card>
      </el-col>
      <el-col :span="10">
        <el-card shadow="hover">
          <template #header>Recarga por país（USD）</template>
          <div ref="countryChart" style="height: 320px" />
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
import * as echarts from 'echarts'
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
  await renderCharts()
})

// H04：趋势线 + 国别饼图（echarts；数据源 /admin/stats/daily 与 /admin/track/reports）
const trendChart = ref(null)
const countryChart = ref(null)

async function renderCharts() {
  try {
    const daily = await api.get('/stats/daily', { params: { days: 7 } })
    if (daily.code === 200) {
      const d = daily.data
      const tc = echarts.init(trendChart.value)
      tc.setOption({
        tooltip: { trigger: 'axis' },
        legend: { data: ['Recarga (MXN)', 'Registros', 'Aperturas'] },
        grid: { left: 60, right: 20, top: 40, bottom: 30 },
        xAxis: { type: 'category', data: d.days },
        yAxis: { type: 'value' },
        series: [
          { name: 'Recarga (MXN)', type: 'line', smooth: true, data: d.days.map((k) => d.deposits[k] || 0) },
          { name: 'Registros', type: 'line', smooth: true, data: d.days.map((k) => d.registers[k] || 0) },
          { name: 'Aperturas', type: 'line', smooth: true, data: d.days.map((k) => d.opens[k] || 0) },
        ],
      })
    }
    const rep = await api.get('/track/reports')
    if (rep.code === 200) {
      const rows = (rep.data.by_country_deposits || []).filter((r) => r.usd !== null && r.usd !== undefined)
      const cc = echarts.init(countryChart.value)
      cc.setOption({
        tooltip: { trigger: 'item', formatter: '{b}: USD {c} ({d}%)' },
        legend: { bottom: 0 },
        series: [{ type: 'pie', radius: ['40%', '65%'], data: rows.map((r) => ({ name: r.country, value: r.usd })) }],
      })
    }
  } catch (e) { /* 图表数据失败不阻断面板 */ }
}
</script>

<style scoped>
.dashboard h2 { margin-bottom: 20px; }
.stat-value { font-size: 24px; font-weight: bold; color: #409eff; }
</style>
