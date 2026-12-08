<template>
  <div class="region-overview">
    <el-card>
      <template #header><b>地区与币种</b> (apertura / coberturas de retiro / canales)</template>

      <h4>国家es abiertos — BR/AR 因政策封锁</h4>
      <el-checkbox-group v-model="openList">
        <el-checkbox v-for="c in selectableCountries" :key="c" :label="c" :disabled="hardBlocked.includes(c)">{{ c }}</el-checkbox>
      </el-checkbox-group>
      <div class="locked-row">
        <el-tag v-for="c in hardBlocked" :key="c" type="danger" effect="dark" style="margin-right:8px">{{ c }} · 已封锁（政策）</el-tag>
      </div>

      <h4>国家es en mantenimiento</h4>
      <el-checkbox-group v-model="maintList">
        <el-checkbox v-for="c in selectableCountries" :key="c" :label="c">{{ c }}</el-checkbox>
      </el-checkbox-group>

      <h4>出金覆盖（货币最小单位）</h4>
      <el-table :data="cashoutRows" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="国家" width="80" />
        <el-table-column prop="currency" label="币种" width="90" />
        <el-table-column label="手续费（minor)" width="160">
          <template #default="{ row }"><el-input-number v-model="row.fee" :min="0" size="small" controls-position="right" @change="markEdited(row)" /></template>
        </el-table-column>
        <el-table-column label="最低（最小单位）" width="160">
          <template #default="{ row }"><el-input-number v-model="row.min" :min="0" size="small" controls-position="right" @change="markEdited(row)" /></template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }"><el-tag v-if="row.overridden" size="small" type="warning">已修改</el-tag><el-tag v-else size="small" type="info">默认</el-tag></template>
        </el-table-column>
      </el-table>

      <h4>分国别渠道（只读）</h4>
      <el-table :data="channelRows" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="国家" width="80" />
        <el-table-column prop="channel" label="渠道" width="110" />
        <el-table-column prop="min" label="最低（最小单位）" width="140" />
        <el-table-column prop="max" label="最高（最小单位）" width="140" />
        <el-table-column label="仅充值" width="120">
          <template #default="{ row }">{{ row.deposit_only ? '是' : 'No' }}</template>
        </el-table-column>
      </el-table>

      <el-button type="primary" :loading="saving" @click="save">保存配置</el-button>
    </el-card>

    <el-card style="margin-top: 12px">
      <template #header><b>分国别报表</b> （点击 / 注册 / 充值 USD）</template>
      <h4>分国别归因</h4>
      <el-table :data="reports.by_country || []" size="small" style="margin-bottom: 16px">
        <el-table-column prop="country" label="国家" width="90" />
        <el-table-column prop="clicks" label="点击" width="90" />
        <el-table-column prop="registered" label="注册" width="100" />
      </el-table>
      <h4>分国别充值（折算 USD）</h4>
      <el-table :data="reports.by_country_deposits || []" size="small">
        <el-table-column prop="country" label="国家" width="80" />
        <el-table-column prop="currency" label="币种" width="90" />
        <el-table-column prop="orders" label="订单数" width="100" />
        <el-table-column prop="total_minor" label="Total (minor)" width="130" />
        <el-table-column label="USD" width="120">
          <template #default="{ row }">
            <span v-if="row.usd !== null && row.usd !== undefined">USD {{ row.usd }}</span>
            <el-tag v-else type="warning" size="small">汇率待定</el-tag>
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

export default {
  name: 'RegionOverview',
  data() {
    return {
      hardBlocked: ['BR', 'AR'],
      openList: ['MX'], maintList: [], channelRows: [],
      cashoutRows: [],
      reports: {},
      saving: false,
      editedCountries: [], // N47：只提交运营真正改过的国家
    }
  },
  computed: {
    selectableCountries() { return ALL },
  },
  async mounted() {
    try {
      const cfg = await api.get('/region/config')
      if (cfg.data.region_policy) {
        this.openList = cfg.data.region_policy.open || ['MX']
        this.maintList = cfg.data.region_policy.maintenance || []
      }
      // N47：行来自服务端 effectivePolicy（基础策略 + 覆盖），不再写死缺省
      const eff = cfg.data.effective || {}
      this.cashoutRows = Object.entries(eff).map(([country, v]) => ({ country, currency: v.currency, fee: v.fee, min: v.min, overridden: !!v.overridden }))
      this.channelRows = Object.entries(cfg.data.channels || {}).flatMap(([country, list]) => list.map((ch) => ({ country, ...ch })))
    } catch (e) { /* interceptor */ }
    try {
      const rep = await api.get('/track/reports')
      this.reports = rep.data || {}
    } catch (e) { /* interceptor */ }
  },
  methods: {
    markEdited(row) {
      if (!this.editedCountries.includes(row.country)) this.editedCountries.push(row.country)
    },
    async save() {
      if (this.openList.some((c) => this.hardBlocked.includes(c))) {
        this.$message.error('BR/AR 不可开放（政策）')
        return
      }
      this.saving = true
      try {
        // N47：只写运营改过的国家——未编辑国家的覆盖不被整表写回
        const cashout_country = {}
        for (const row of this.cashoutRows) {
          if (this.editedCountries.includes(row.country)) cashout_country[row.country] = { fee: row.fee, min: row.min }
        }
        await api.post('/region/config', { region_policy: { maintenance: this.maintList, open: this.openList }, cashout_country })
        this.$message.success('配置已保存')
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
