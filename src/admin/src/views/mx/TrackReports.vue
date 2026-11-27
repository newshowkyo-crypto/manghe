<template>
  <div class="track-reports">
    <el-card>
      <template #header>
        <b>Reportes de atribución</b>
        <el-button size="small" style="float:right" @click="exportCsv">Exportar CSV</el-button>
      </template>
      <el-form inline>
        <el-form-item label="Desde"><el-date-picker v-model="from" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="Hasta"><el-date-picker v-model="to" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item><el-button @click="load">Consultar</el-button></el-form-item>
      </el-form>

      <h4>Por link (slug)</h4>
      <el-table :data="r.by_link" size="small" style="margin-bottom: 16px">
        <el-table-column prop="slug" label="slug" width="120" />
        <el-table-column prop="clicks" label="Clics" width="90" />
        <el-table-column prop="registered" label="Registros" width="90" />
      </el-table>

      <h4>Por canal</h4>
      <el-table :data="r.by_channel" size="small" style="margin-bottom: 16px">
        <el-table-column prop="channel" label="Canal" width="140" />
        <el-table-column prop="clicks" label="Clics" width="90" />
        <el-table-column prop="registered" label="Registros" width="90" />
      </el-table>

      <h4>Por país</h4>
      <el-table :data="r.by_country || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="País" width="90" />
        <el-table-column prop="clicks" label="Clics" width="90" />
        <el-table-column prop="registered" label="Registros" width="100" />
      </el-table>

      <h4>Recargas por país (USD; FX pendiente = sin tipo de cambio)</h4>
      <el-table :data="r.by_country_deposits || []" size="small" style="margin-bottom: 16px">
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

      <h4>Por código KOL</h4>
      <el-table :data="r.by_kol" size="small">
        <el-table-column prop="code" label="Código" width="120" />
        <el-table-column prop="alias" label="Alias" width="120" />
        <el-table-column prop="registers" label="Registros" width="80" />
        <el-table-column label="Comisión acumulada (MX$)" width="130">
          <template #default="{ row }">{{ (row.commissions_mx / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="status" label="Estado" width="90" />
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api, { downloadFile } from '../../utils/api'

export default {
  name: 'TrackReports',
  data() { return { from: '', to: '', r: { by_link: [], by_channel: [], by_kol: [] } } },
  async mounted() { this.load() },
  methods: {
    async load() {
      try {
        const r = await api.get('/track/reports', { params: { from: this.from, to: this.to } })
        this.r = r.data
      } catch (e) { /* interceptor */ }
    },
    async exportCsv() { try { await downloadFile('/track/reports.csv', 'track_report.csv', { params: { from: this.from || '', to: this.to || '' } }) } catch (e) { /* interceptor */ } },
  },
}
</script>
