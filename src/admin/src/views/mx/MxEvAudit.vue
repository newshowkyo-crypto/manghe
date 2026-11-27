<template>
  <div class="mx-ev-audit">
    <el-card>
      <template #header><b>Versiones de probabilidades y reporte EV</b> (línea roja A2: EV ≥ precio; Σodds = 10000)</template>
      <el-table :data="boxes" v-loading="loading" :row-class-name="rowClass">
        <el-table-column prop="box_id" label="ID de caja" width="90" />
        <el-table-column prop="name" label="Caja" width="180" />
        <el-table-column label="price" width="120">
          <template #default="{ row }">MX${{ (row.price_mx / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="EV" width="120">
          <template #default="{ row }">MX${{ (row.ev_mx / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="EV−price" width="120">
          <template #default="{ row }">{{ row.delta === null ? '—' : 'MX$' + (row.delta / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="sum_bps" label="Σbps" width="100" />
        <el-table-column label="Veredicto">
          <template #default="{ row }">
            <el-tag :type="row.verdict === 'PASS' ? 'success' : 'danger'">{{ row.verdict }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'MxEvAudit',
  data() { return { boxes: [], loading: false } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try { const r = await api.get('/fair/audit'); this.boxes = r.data.boxes } catch (e) { /* interceptor */ }
      this.loading = false
    },
    rowClass({ row }) { return row.verdict === 'PASS' ? '' : 'row-fail' },
  },
}
</script>

<style scoped>
:deep(.row-fail) { background: #fef0f0; }
</style>
