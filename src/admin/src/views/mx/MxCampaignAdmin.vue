<template>
  <div class="mx-campaign-admin">
    <el-card>
      <template #header>
        <b>Campañas MX</b>
        <el-button size="small" style="float:right" @click="exportCsv">Exportar CSV</el-button>
      </template>
      <el-table :data="list" v-loading="loading" size="small">
        <el-table-column prop="key" label="Key" width="180" />
        <el-table-column prop="name" label="Nombre" width="200" />
        <el-table-column prop="category" label="Categoría" width="100" />
        <el-table-column label="Activa" width="80">
          <template #default="{ row }">
            <el-switch v-model="row.enabled" @change="toggle(row)" />
          </template>
        </el-table-column>
        <el-table-column prop="participants" label="Participantes" width="90" />
        <el-table-column label="Otorgado (MX$)" width="110">
          <template #default="{ row }">{{ (row.granted_mx / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="Uso de presupuesto" width="100">
          <template #default="{ row }">{{ row.budget_pct === null ? 'Sin límite' : row.budget_pct + '%' }}</template>
        </el-table-column>
        <el-table-column prop="first_open_count" label="Primeras aperturas" width="120" />
        <el-table-column label="Configuración (JSON)">
          <template #default="{ row }">
            <el-input v-model="row.configText" type="textarea" :rows="2" />
          </template>
        </el-table-column>
        <el-table-column label="Acciones" width="90">
          <template #default="{ row }">
            <el-button size="small" type="primary" @click="save(row)">Guardar</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api, { downloadFile } from '../../utils/api'

export default {
  name: 'MxCampaignAdmin',
  data() { return { list: [], loading: false } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try {
        const r = await api.get('/campaign/list')
        this.list = (r.data.campaigns || []).map((c) => ({ ...c, configText: JSON.stringify(c.config) }))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async toggle(row) {
      try { await api.post('/campaign/update', { key: row.key, enabled: row.enabled }) } catch (e) { this.load() }
    },
    async save(row) {
      try {
        const patch = JSON.parse(row.configText)
        await api.post('/campaign/update', { key: row.key, enabled: row.enabled, config_patch: patch })
        this.$message.success('Guardado')
      } catch (e) { this.$message.error('JSON no válido') }
    },
    async exportCsv() { try { await downloadFile('/campaign/report.csv', 'campaign_report.csv') } catch (e) { /* interceptor */ } },
  },
}
</script>
