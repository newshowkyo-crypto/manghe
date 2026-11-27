<template>
  <div class="mx-agency-admin">
    <el-card>
      <template #header>
        <b>Comisiones de afiliados MX</b>
        <el-button size="small" style="float:right" @click="exportCsv">Liquidación T+7 (CSV)</el-button>
      </template>
      <el-table :data="items" v-loading="loading" size="small">
        <el-table-column prop="member_id" label="ID de agente" width="90" />
        <el-table-column label="Total (MX$)" width="110">
          <template #default="{ row }">{{ (row.total / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="Congelado" width="90">
          <template #default="{ row }">{{ (row.frozen / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="Liquidado" width="90">
          <template #default="{ row }">{{ (row.settled / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="Cancelado" width="90">
          <template #default="{ row }">{{ (row.cancelled / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="entries" label="Registros" width="70" />
      </el-table>
    </el-card>

    <el-card style="margin-top: 16px">
      <template #header><b>Generación de materiales</b> (link corto + QR PNG + paquete de textos → zip)</template>
      <el-form inline>
        <el-form-item label="Código KOL"><el-input v-model="refCode" placeholder="KOL01" /></el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="generating" @click="material">Generar y descargar zip</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script>
import api, { downloadFile } from '../../utils/api'

export default {
  name: 'MxAgencyAdmin',
  data() { return { items: [], loading: false, refCode: '', generating: false } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try {
        const r = await api.get('/agency/commissions')
        this.items = r.data.items || []
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async exportCsv() { try { await downloadFile('/agency/settlement.csv', 'agency_settlement.csv') } catch (e) { /* interceptor */ } },
    async material() {
      if (!this.refCode) { this.$message.warning('Escribe el código KOL'); return }
      this.generating = true
      try {
        const r = await api.post('/agency/material', { ref_code: this.refCode }, { responseType: 'blob' })
        const blob = r && r.data instanceof Blob ? r.data : new Blob([r])
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'material_' + this.refCode + '.zip'
        a.click()
        URL.revokeObjectURL(url)
      } catch (e) { /* interceptor */ }
      this.generating = false
    },
  },
}
</script>
