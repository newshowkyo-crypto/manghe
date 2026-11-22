<template>
  <div class="region-overview">
    <el-card>
      <template #header><b>Regiones y Monedas</b>（F05：开放名单 / 出金覆盖 / 通道注册表）</template>

      <h4>开放地区（open）— BR/AR 策略锁定不可开放</h4>
      <el-checkbox-group v-model="openList">
        <el-checkbox v-for="c in selectableCountries" :key="c" :label="c" :disabled="hardBlocked.includes(c)">{{ c }}</el-checkbox>
      </el-checkbox-group>
      <div class="locked-row">
        <el-tag v-for="c in hardBlocked" :key="c" type="danger" effect="dark" style="margin-right:8px">{{ c }} · Bloqueado (política)</el-tag>
      </div>

      <h4>维护名单（maintenance）</h4>
      <el-checkbox-group v-model="maintList">
        <el-checkbox v-for="c in selectableCountries" :key="c" :label="c">{{ c }}</el-checkbox>
      </el-checkbox-group>

      <h4>出金费率覆盖（cashout_country，本币 minor unit）</h4>
      <el-table :data="cashoutRows" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="País" width="80" />
        <el-table-column prop="currency" label="Moneda" width="90" />
        <el-table-column label="Comisión (minor)" width="160">
          <template #default="{ row }"><el-input-number v-model="row.fee" :min="0" size="small" controls-position="right" /></template>
        </el-table-column>
        <el-table-column label="Mínimo (minor)" width="160">
          <template #default="{ row }"><el-input-number v-model="row.min" :min="0" size="small" controls-position="right" /></template>
        </el-table-column>
      </el-table>

      <h4>通道注册表（只读）</h4>
      <el-table :data="channelRows" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="País" width="80" />
        <el-table-column prop="channel" label="Canal" width="110" />
        <el-table-column prop="min" label="Mínimo (minor)" width="140" />
        <el-table-column prop="max" label="Máximo (minor)" width="140" />
        <el-table-column label="Solo depósito" width="120">
          <template #default="{ row }">{{ row.deposit_only ? 'Sí' : 'No' }}</template>
        </el-table-column>
      </el-table>

      <el-button type="primary" :loading="saving" @click="save">Guardar configuración</el-button>
    </el-card>

    <el-card style="margin-top: 12px">
      <template #header><b>Reporte por país</b>（点击 / 注册 / 充值 USD 折算）</template>
      <h4>归因按国</h4>
      <el-table :data="reports.by_country || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="País" width="90" />
        <el-table-column prop="clicks" label="Clics" width="90" />
        <el-table-column prop="registered" label="Registros" width="100" />
      </el-table>
      <h4>充值按国（USD 折算）</h4>
      <el-table :data="reports.by_country_deposits || []" size="small">
        <el-table-column prop="country" label="País" width="80" />
        <el-table-column prop="currency" label="Moneda" width="90" />
        <el-table-column prop="orders" label="Órdenes" width="100" />
        <el-table-column prop="total_minor" label="Total (minor)" width="130" />
        <el-table-column label="USD" width="120">
          <template #default="{ row }">
            <span v-if="row.usd !== null && row.usd !== undefined">USD {{ row.usd }}</span>
            <el-tag v-else type="warning" size="small">FX pendiente</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
// F05：国别运营总览（region_policy + cashout_country 覆盖 + 通道注册表 + 按国报表）
// BR/AR 硬红线：前端锁定 + 后端 422 兜底（admin-mx region/config）
import api from '../../utils/api'

const ALL = ['MX', 'CO', 'CL', 'PE', 'BR', 'AR']
const POLICY = { MX: { currency: 'MXN', fee: 1500, min: 20000 }, CO: { currency: 'COP', fee: 300000, min: 2000000 }, CL: { currency: 'CLP', fee: 100000, min: 1000000 }, PE: { currency: 'PEN', fee: 500, min: 5000 } }

export default {
  name: 'RegionOverview',
  data() {
    return {
      hardBlocked: ['BR', 'AR'],
      openList: ['MX'], maintList: [], channelRows: [],
      cashoutRows: ALL.filter((c) => POLICY[c]).map((c) => ({ country: c, currency: POLICY[c].currency, fee: POLICY[c].fee, min: POLICY[c].min })),
      reports: {},
      saving: false,
    }
  },
  computed: {
    selectableCountries() { return ALL },
  },
  async mounted() {
    try {
      const cfg = await api.get('/admin/region/config')
      if (cfg.data.region_policy) {
        this.openList = cfg.data.region_policy.open || ['MX']
        this.maintList = cfg.data.region_policy.maintenance || []
      }
      for (const row of this.cashoutRows) {
        const ov = cfg.data.cashout_country && cfg.data.cashout_country[row.country]
        if (ov) { row.fee = ov.fee; row.min = ov.min }
      }
      this.channelRows = Object.entries(cfg.data.channels || {}).flatMap(([country, list]) => list.map((ch) => ({ country, ...ch })))
    } catch (e) { /* interceptor */ }
    try {
      const rep = await api.get('/admin/track/reports')
      this.reports = rep.data || {}
    } catch (e) { /* interceptor */ }
  },
  methods: {
    async save() {
      if (this.openList.some((c) => this.hardBlocked.includes(c))) {
        this.$message.error('BR/AR no pueden abrirse (política)')
        return
      }
      this.saving = true
      try {
        const cashout_country = {}
        for (const row of this.cashoutRows) cashout_country[row.country] = { fee: row.fee, min: row.min }
        await api.post('/admin/region/config', { region_policy: { maintenance: this.maintList, open: this.openList }, cashout_country })
        this.$message.success('Configuración guardada')
      } catch (e) { /* interceptor */ }
      this.saving = false
    },
  },
}
</script>

<style scoped>
.region-overview { padding: 4px; }
.locked-row { margin: 6px 0 14px; }
h4 { margin: 14px 0 8px; }
</style>
