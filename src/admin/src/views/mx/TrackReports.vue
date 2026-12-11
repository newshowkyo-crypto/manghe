<template>
  <div class="track-reports">
    <el-card>
      <template #header>
        <b>归因报表</b>
        <el-button size="small" style="float:right" @click="exportCsv">导出 CSV</el-button>
      </template>
      <el-form inline>
        <el-form-item label="开始"><el-date-picker v-model="from" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item label="结束"><el-date-picker v-model="to" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item><el-button @click="load">查询</el-button></el-form-item>
      </el-form>

      <h4>按链接</h4>
      <el-table :data="r.by_link" size="small" style="margin-bottom: 16px">
        <el-table-column prop="slug" label="短链标识" width="120" />
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="90" />
      </el-table>

      <h4>按渠道</h4>
      <el-table :data="r.by_channel" size="small" style="margin-bottom: 16px">
        <el-table-column label="渠道" width="140">
          <template #default="{ row }">{{ channelName(row.channel) }}</template>
        </el-table-column>
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="90" />
      </el-table>

      <h4>按国家</h4>
      <el-table :data="r.by_country || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="国家" width="90" />
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="100" />
      </el-table>

      <h4>分国别充值（USD；汇率待定）</h4>
      <el-table :data="r.by_country_deposits || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="国家" width="80" />
        <el-table-column prop="currency" label="币种" width="90" />
        <el-table-column prop="orders" label="订单数" width="100" />
        <el-table-column prop="total_minor" label="合计（最小货币单位）" width="170" />
        <el-table-column label="USD" width="120">
          <template #default="{ row }">
            <span v-if="row.usd !== null && row.usd !== undefined">USD {{ row.usd }}</span>
            <el-tag v-else type="warning" size="small">汇率待定</el-tag>
          </template>
        </el-table-column>
      </el-table>

      <h4>按 KOL 代码</h4>
      <el-table :data="r.by_kol" size="small">
        <el-table-column prop="code" label="代码" width="120" />
        <el-table-column prop="alias" label="别名" width="120" />
        <el-table-column prop="registers" label="注册" width="80" />
        <el-table-column label="累计佣金 (MX$)" width="130">
          <template #default="{ row }">{{ (row.commissions_mx / 100).toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">{{ kolStatus(row.status) }}</template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api, { downloadFile } from '../../utils/api'

// 渠道标识与 KOL 状态 → 显示名（渠道词表与推广链接页 TrackLinks 是同一份）
const CHANNELS = { richads: 'RichAds', pop: '弹窗', tiktok: 'TikTok', meta: 'Meta', kol: 'KOL', other: '其他' }
const KOL_STATUS = { active: '启用', suspended: '已停用' }

export default {
  name: 'TrackReports',
  data() { return { from: '', to: '', r: { by_link: [], by_channel: [], by_kol: [] } } },
  async mounted() { this.load() },
  methods: {
    channelName: (c) => CHANNELS[c] || c,
    kolStatus: (s) => KOL_STATUS[s] || s,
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
