<template>
  <div class="mx-ev-audit">
    <el-card>
      <template #header><b>Probabilidades版本与 EV 校验报告</b>（红线 A2：EV ≥ price；odds Σbps = 10000）</template>
      <el-table :data="boxes" v-loading="loading" :row-class-name="rowClass">
        <el-table-column prop="box_id" label="盒ID" width="90" />
        <el-table-column prop="name" label="盒名" width="180" />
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
        <el-table-column label="结论">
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
