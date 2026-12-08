<template>
  <div class="mx-agency-admin">
    <el-card>
      <template #header>
        <b>MX 代理佣金</b>
        <el-button size="small" style="float:right" @click="exportCsv">T+7 结算 (CSV)</el-button>
      </template>
      <el-table :data="items" v-loading="loading" size="small">
        <el-table-column prop="member_id" label="代理 ID" width="90" />
        <el-table-column label="合计 (MX$)" width="110">
          <template #default="{ row }">{{ (row.total / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="冻结" width="90">
          <template #default="{ row }">{{ (row.frozen / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="已结算" width="90">
          <template #default="{ row }">{{ (row.settled / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="已取消" width="90">
          <template #default="{ row }">{{ (row.cancelled / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column prop="entries" label="注册" width="70" />
      </el-table>
    </el-card>

    <el-card style="margin-top: 16px">
      <template #header><b>物料生成</b> (link corto + QR PNG + paquete de textos → zip)</template>
      <el-form inline>
        <el-form-item label="KOL 代码"><el-input v-model="refCode" placeholder="KOL01" /></el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="generating" @click="material">生成并下载 zip</el-button>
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
      if (!this.refCode) { this.$message.warning('请填写 KOL 代码'); return }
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
