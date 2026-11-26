<template>
  <div class="mx-self-exclusion">
    <el-card>
      <template #header><b>Exclusión voluntaria — Lista (solo lectura)</b> · no se ofrece anulación desde el panel (G-55)</template>
      <el-table :data="list" v-loading="loading" style="width: 100%">
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column prop="mobile" label="Teléfono" width="140" />
        <el-table-column prop="nickname" label="Alias" min-width="140" />
        <el-table-column label="Período" width="140">
          <template #default="{ row }">
            <el-tag :type="row.permanent ? 'danger' : 'warning'">{{ row.permanent ? 'Permanente' : 'Temporal' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="self_excluded_at" label="Desde" width="180" />
        <el-table-column label="Hasta" width="180">
          <template #default="{ row }">{{ row.self_excluded_until || '—' }}</template>
        </el-table-column>
        <el-table-column label="Estado" width="130">
          <template #default="{ row }">
            <el-tag :type="row.active ? 'danger' : 'info'">{{ row.active ? 'Activa' : 'Expirada' }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'MxSelfExclusion',
  data() { return { list: [], loading: false } },
  async mounted() {
    this.loading = true
    try { const r = await api.get('/mx/self_exclusion/list'); this.list = (r.data && r.data.list) || [] } catch (e) { /* interceptor */ }
    this.loading = false
  },
}
</script>
