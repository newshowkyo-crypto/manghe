<template>
  <div class="track-reports">
    <el-card>
      <template #header>
        <b>归因报表</b>
        <el-button size="small" style="float:right" @click="exportCsv">Exportar CSV</el-button>
      </template>
      <el-form inline>
        <el-form-item label="从"><el-date-picker v-model="from" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="至"><el-date-picker v-model="to" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item><el-button @click="load">查询</el-button></el-form-item>
      </el-form>

      <h4>按链接（short_link slug）</h4>
      <el-table :data="r.by_link" size="small" style="margin-bottom: 16px">
        <el-table-column prop="slug" label="slug" width="120" />
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="90" />
      </el-table>

      <h4>按渠道</h4>
      <el-table :data="r.by_channel" size="small" style="margin-bottom: 16px">
        <el-table-column prop="channel" label="渠道" width="140" />
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="90" />
      </el-table>

      <h4>按国别（F05：投流分国）</h4>
      <el-table :data="r.by_country || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="País" width="90" />
        <el-table-column prop="clicks" label="Clics" width="90" />
        <el-table-column prop="registered" label="Registros" width="100" />
      </el-table>

      <h4>充值按国（USD 折算；FX pendiente=无汇率行）</h4>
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

      <h4>按 KOL 码</h4>
      <el-table :data="r.by_kol" size="small">
        <el-table-column prop="code" label="码" width="120" />
        <el-table-column prop="alias" label="别名" width="120" />
        <el-table-column prop="registers" label="注册" width="80" />
        <el-table-column label="应计佣金(MX$)" width="130">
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
