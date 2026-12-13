<template>
  <div class="dashboard">
    <h2>首页</h2>
    <el-row :gutter="20">
      <el-col :span="6" :xs="12" :sm="12">
        <el-card shadow="hover">
          <template #header>今日开盒</template>
          <div class="stat-value">{{ stats.today_opens }}</div>
        </el-card>
      </el-col>
      <el-col :span="6" :xs="12" :sm="12">
        <el-card shadow="hover">
          <template #header>今日充值</template>
          <div class="stat-value">
            <div v-for="(v, cur) in stats.today_deposit_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.today_deposit_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6" :xs="12" :sm="12">
        <el-card shadow="hover">
          <template #header>注册用户</template>
          <div class="stat-value">{{ stats.member_count }}</div>
        </el-card>
      </el-col>
      <el-col :span="6" :xs="12" :sm="12">
        <el-card shadow="hover">
          <template #header>在售盒子</template>
          <div class="stat-value">{{ stats.box_on_sale }}</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- H04：可视化（echarts 趋势 + 国别饼图） -->
    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="14" :xs="24" :sm="24">
        <el-card shadow="hover">
          <template #header>近 7 天趋势（充值 MXN / 注册 / 开盒）——充值仅含 MXN</template>
          <div v-if="hasTrendData" ref="trendChart" style="height: 320px" />
          <el-empty v-else description="暂无趋势数据" :image-size="80" />
        </el-card>
      </el-col>
      <el-col :span="10" :xs="24" :sm="24">
        <el-card shadow="hover">
          <template #header>各国充值（USD）</template>
          <div v-if="hasCountryData" ref="countryChart" style="height: 320px" />
          <el-empty v-else description="暂无充值数据" :image-size="80" />
        </el-card>
      </el-col>
    </el-row>

    <!-- 累计指标：五张等宽卡（原栅格 6/6/4/4/4，同一行宽度不一致）；窄屏自动换成三列 -->
    <div class="kpi-row">
      <el-card shadow="hover" class="kpi-card">
        <template #header>累计开盒</template>
        <div class="stat-value">{{ stats.total_opens }}</div>
      </el-card>
      <el-card shadow="hover" class="kpi-card">
        <template #header>已发奖品</template>
        <div class="stat-value">{{ stats.total_prizes }}</div>
      </el-card>
      <el-card shadow="hover" class="kpi-card">
        <template #header>累计充值</template>
        <div class="stat-value stat-small">
          <div v-for="(v, cur) in stats.deposit_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
          <span v-if="!Object.keys(stats.deposit_total_by_currency || {}).length">—</span>
        </div>
      </el-card>
      <el-card shadow="hover" class="kpi-card">
        <template #header>累计回购</template>
        <div class="stat-value stat-small">
          <div v-for="(v, cur) in stats.recycle_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
          <span v-if="!Object.keys(stats.recycle_total_by_currency || {}).length">—</span>
        </div>
      </el-card>
      <el-card shadow="hover" class="kpi-card">
        <template #header>累计提现</template>
        <div class="stat-value stat-small">
          <div v-for="(v, cur) in stats.cashout_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
          <span v-if="!Object.keys(stats.cashout_total_by_currency || {}).length">—</span>
        </div>
      </el-card>
    </div>

    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="12" :xs="24" :sm="24">
        <el-card shadow="hover">
          <template #header>对账</template>
          <div v-if="recon">
            <el-tag :type="reconOk ? 'success' : 'warning'" style="margin-bottom: 8px">
              {{ reconOk ? '无差异' : '有差异' }}
            </el-tag>
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item label="未对平会员">{{ recon.identity ? recon.identity.mismatch_count : '—' }}</el-descriptions-item>
              <el-descriptions-item label="已支付但无交易流水">{{ checkCount('paid_order_missing_txn') }}</el-descriptions-item>
              <el-descriptions-item label="负余额">{{ checkCount('negative_balance') }}</el-descriptions-item>
              <el-descriptions-item label="已付提现缺 SPEI 参考号">{{ checkCount('paid_cashout_missing_ref') }}</el-descriptions-item>
              <el-descriptions-item label="卡在已批准超 24h 的提现">{{ checkCount('cashout_stuck_approved') }}</el-descriptions-item>
            </el-descriptions>
          </div>
          <span v-else>—</span>
        </el-card>
      </el-col>
      <el-col :span="12" :xs="24" :sm="24">
        <el-card shadow="hover">
          <template #header>累计佣金（已付提现）</template>
          <div class="stat-value stat-small">
            <div v-for="(v, cur) in stats.fee_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.fee_total_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top: 20px">
      <template #header>系统信息</template>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="系统版本">V1.0.0</el-descriptions-item>
        <el-descriptions-item label="数据库">SQLite</el-descriptions-item>
        <el-descriptions-item label="后端框架">Node.js + Express</el-descriptions-item>
        <el-descriptions-item label="前端框架">Vue 3 + Element Plus</el-descriptions-item>
      </el-descriptions>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import * as echarts from 'echarts'
import api from '../utils/api'

const stats = ref({
  today_opens: 0,
  today_deposit_by_currency: {},
  member_count: 0,
  box_on_sale: 0,
  total_opens: 0,
  total_prizes: 0,
  deposit_total_by_currency: {},
  recycle_total_by_currency: {},
  cashout_total_by_currency: {},
  fee_total_by_currency: {},
})
const recon = ref(null)

const reconOk = computed(() => {
  if (!recon.value || !recon.value.identity) return true
  if (recon.value.identity.mismatch_count !== 0) return false
  return (recon.value.checks || []).every((c) => c.count === 0)
})
const checkCount = (name) => {
  const c = (recon.value && recon.value.checks || []).find((x) => x.name === name)
  return c ? c.count : '—'
}

// N50：金额按币种与主单位显示（如 MXN 1,234.00），不写死符号
const fmtByCurrency = (minor, currency) => {
  if (minor == null) return '—'
  return (currency || 'MXN') + ' ' + (Number(minor) / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
  // N50：对账数据取不到（403 等）时静默，不弹提示
  try {
    const r = await api.get('/reconciliation')
    if (r.code === 200) recon.value = r.data
  } catch (e) { /* 静默 */ }
  await renderCharts()
})

// H04：趋势线 + 国别饼图（echarts；数据源 /admin/stats/daily 与 /admin/track/reports）
const trendChart = ref(null)
const countryChart = ref(null)
// 没有数据时不画图（空饼图是一个没有含义的灰色圆环），改显示空状态
const hasTrendData = ref(false)
const hasCountryData = ref(false)

// 图表随实际列宽变化重排，离开页面时释放画布。
const charts = new Map()
let observer
function mountChart(element) {
  observer ??= new ResizeObserver(entries => {
    for (const { target } of entries) charts.get(target)?.resize()
  })
  const chart = echarts.init(element)
  charts.set(element, chart)
  observer.observe(element)
  return chart
}
onUnmounted(() => {
  observer?.disconnect()
  charts.forEach(chart => chart.dispose())
  charts.clear()
})

async function renderCharts() {
  try {
    const daily = await api.get('/stats/daily', { params: { days: 7 } })
    if (daily.code === 200) {
      const d = daily.data
      hasTrendData.value = Array.isArray(d.days) && d.days.length > 0
      await nextTick() // 图表容器随 v-if 才渲染出来，init 前要等一拍
      if (hasTrendData.value && trendChart.value) {
        const tc = mountChart(trendChart.value)
        tc.setOption({
          tooltip: { trigger: 'axis' },
          legend: { data: ['充值 (MXN)', '注册', '开盒'] },
          grid: { left: 60, right: 20, top: 40, bottom: 30 },
          xAxis: { type: 'category', data: d.days },
          yAxis: { type: 'value' },
          series: [
            { name: '充值 (MXN)', type: 'line', smooth: true, data: d.days.map((k) => d.deposits[k] || 0) },
            { name: '注册', type: 'line', smooth: true, data: d.days.map((k) => d.registers[k] || 0) },
            { name: '开盒', type: 'line', smooth: true, data: d.days.map((k) => d.opens[k] || 0) },
          ],
        })
      }
    }
  } catch (e) { /* 图表数据失败不阻断面板（403 静默） */ }
  try {
    const rep = await api.get('/track/reports')
    if (rep.code === 200) {
      const rows = (rep.data.by_country_deposits || []).filter((r) => r.usd !== null && r.usd !== undefined)
      hasCountryData.value = rows.length > 0
      await nextTick()
      if (hasCountryData.value && countryChart.value) {
        const cc = mountChart(countryChart.value)
        cc.setOption({
          tooltip: { trigger: 'item', formatter: '{b}: USD {c} ({d}%)' },
          legend: { bottom: 0 },
          series: [{ type: 'pie', radius: ['40%', '65%'], data: rows.map((r) => ({ name: r.country, value: r.usd })) }],
        })
      }
    }
  } catch (e) { /* 静默 */ }
}
</script>

<style scoped>
.dashboard h2 { margin-bottom: 20px; }
.stat-value { font-size: 24px; font-weight: bold; color: var(--el-text-link); }
.stat-small { font-size: 16px; }
.kpi-row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 20px; margin-top: 20px; }
.kpi-card { min-width: 0; }
@media (max-width: 1200px) {
  .kpi-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.dashboard .el-row { row-gap: 16px; }
.dashboard .stat-value { overflow-wrap: anywhere; }
@media (max-width: 700px) {
  .kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .stat-value { font-size: 18px; }
}
@media (max-width: 380px) {
  .kpi-row { grid-template-columns: 1fr; }
}
</style>
