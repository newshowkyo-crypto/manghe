<template>
  <div class="dashboard">
    <h2>Inicio</h2>
    <el-row :gutter="20">
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Aperturas de hoy</template>
          <div class="stat-value">{{ stats.today_opens }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Recargas de hoy</template>
          <div class="stat-value">
            <div v-for="(v, cur) in stats.today_deposit_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.today_deposit_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Usuarios registrados</template>
          <div class="stat-value">{{ stats.member_count }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Cajas en venta</template>
          <div class="stat-value">{{ stats.box_on_sale }}</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- H04：可视化（echarts 趋势 + 国别饼图） -->
    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="14">
        <el-card shadow="hover">
          <template #header>Tendencia 7 días (Recarga MXN / Registros / Aperturas) — recarga solo incluye MXN</template>
          <div ref="trendChart" style="height: 320px" />
        </el-card>
      </el-col>
      <el-col :span="10">
        <el-card shadow="hover">
          <template #header>Recarga por país (USD)</template>
          <div ref="countryChart" style="height: 320px" />
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Aperturas totales</template>
          <div class="stat-value">{{ stats.total_opens }}</div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover">
          <template #header>Premios entregados</template>
          <div class="stat-value">{{ stats.total_prizes }}</div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover">
          <template #header>Recargas acumuladas</template>
          <div class="stat-value stat-small">
            <div v-for="(v, cur) in stats.deposit_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.deposit_total_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover">
          <template #header>Reciclajes acumulados</template>
          <div class="stat-value stat-small">
            <div v-for="(v, cur) in stats.recycle_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.recycle_total_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
      <el-col :span="4">
        <el-card shadow="hover">
          <template #header>Retiros acumulados</template>
          <div class="stat-value stat-small">
            <div v-for="(v, cur) in stats.cashout_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.cashout_total_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" style="margin-top: 20px">
      <el-col :span="12">
        <el-card shadow="hover">
          <template #header>Conciliación</template>
          <div v-if="recon">
            <el-tag :type="reconOk ? 'success' : 'warning'" style="margin-bottom: 8px">
              {{ reconOk ? 'Sin discrepancias' : 'Con discrepancias' }}
            </el-tag>
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item label="Socios sin cuadrar">{{ recon.identity ? recon.identity.mismatch_count : '—' }}</el-descriptions-item>
              <el-descriptions-item label="Pagos pagados sin transacción">{{ checkCount('paid_order_missing_txn') }}</el-descriptions-item>
              <el-descriptions-item label="Saldos negativos">{{ checkCount('negative_balance') }}</el-descriptions-item>
              <el-descriptions-item label="Retiros pagados sin referencia SPEI">{{ checkCount('paid_cashout_missing_ref') }}</el-descriptions-item>
              <el-descriptions-item label="Retiros atascados en aprobado (+24 h)">{{ checkCount('cashout_stuck_approved') }}</el-descriptions-item>
            </el-descriptions>
          </div>
          <span v-else>—</span>
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card shadow="hover">
          <template #header>Comisiones acumuladas (retiros pagados)</template>
          <div class="stat-value stat-small">
            <div v-for="(v, cur) in stats.fee_total_by_currency" :key="cur">{{ fmtByCurrency(v, cur) }}</div>
            <span v-if="!Object.keys(stats.fee_total_by_currency || {}).length">—</span>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card style="margin-top: 20px">
      <template #header>Información del sistema</template>
      <el-descriptions :column="2" border>
        <el-descriptions-item label="Versión del sistema">V1.0.0</el-descriptions-item>
        <el-descriptions-item label="Base de datos">SQLite</el-descriptions-item>
        <el-descriptions-item label="Framework del backend">Node.js + Express</el-descriptions-item>
        <el-descriptions-item label="Framework del frontend">Vue 3 + Element Plus</el-descriptions-item>
      </el-descriptions>
    </el-card>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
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
  } catch (e) { /* 图表数据失败不阻断面板（403 静默） */ }
  try {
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
  } catch (e) { /* 静默 */ }
}
</script>

<style scoped>
.dashboard h2 { margin-bottom: 20px; }
.stat-value { font-size: 24px; font-weight: bold; color: #409eff; }
.stat-small { font-size: 16px; }
</style>
