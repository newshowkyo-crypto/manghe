<template>
  <div class="risk-rules">
    <el-card>
      <template #header><b>MX 风控阈值</b> （新账号 / 同源 / 异常回购）</template>
      <el-form label-width="220px" style="max-width: 640px">
        <el-form-item label="出金/充值比"><el-input-number v-model="th.first_withdraw_ratio" :step="0.05" :min="0.1" :max="2" /></el-form-item>
        <el-form-item label="新账号判定天数"><el-input-number v-model="th.new_member_days" :min="1" :max="30" /></el-form-item>
        <el-form-item label="同源账号上限"><el-input-number v-model="th.same_source_limit" :min="2" :max="20" /></el-form-item>
        <el-form-item label="24 小时内回购记录"><el-input-number v-model="th.recycle_count_24h" :min="3" :max="100" /></el-form-item>
        <el-form-item label="回购/开盒比"><el-input-number v-model="th.recycle_open_ratio" :step="0.05" :min="0.1" :max="1" /></el-form-item>
        <el-form-item><el-button type="primary" @click="save">保存</el-button></el-form-item>
      </el-form>
    </el-card>
    <el-card style="margin-top: 14px">
      <template #header><b>告警（未读）</b>
        <el-button size="small" style="float:right" @click="unlock">释放到期佣金</el-button>
      </template>
      <el-table :data="alerts" size="small">
        <el-table-column label="规则" width="180">
          <template #default="{ row }">{{ ruleName(row.type) }}</template>
        </el-table-column>
        <el-table-column label="级别" width="90">
          <template #default="{ row }">{{ levelName(row.level) }}</template>
        </el-table-column>
        <el-table-column prop="member_id" label="会员" width="80" />
        <el-table-column prop="content" label="详情" />
        <el-table-column prop="created_at" label="时间" width="160" />
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

// 告警的规则标识与级别 → 显示名（词表与 API lib/risk-rules.js 写入的值一一对应；词表外原样显示）
const RULES = {
  first_withdraw_ratio: '出金/充值比异常', same_source_graph: '同源账号', recycle_count_24h: '24 小时内回购超限',
  recycle_open_ratio: '回购/开盒比超限', SAME_COUNTRY_MULTI_IP_DEPOSIT: '同日多 IP 充值', CROSS_COUNTRY_WITHDRAW: '跨国出金',
}
const LEVELS = { critical: '严重', warning: '警告' }

export default {
  name: 'RiskRules',
  data() { return { th: {}, alerts: [] } },
  async mounted() {
    try {
      const r = await api.get('/risk/rules'); this.th = r.data.thresholds
      const a = await api.get('/risk/alerts'); this.alerts = a.data.alerts || []
    } catch (e) { /* interceptor */ }
  },
  methods: {
    ruleName: (t) => RULES[t] || t,
    levelName: (l) => LEVELS[l] || l,
    async save() {
      try {
        await api.post('/risk/rules', this.th)
        this.$message.success('已保存')
      } catch (e) { /* interceptor */ }
    },
    async unlock() {
      try {
        const r = await api.post('/agency/unlock-due')
        this.$message.success('settled=' + r.data.settled)
        this.load()
      } catch (e) { /* interceptor */ }
    },
    async load() {
      try {
        const r = await api.get('/risk/rules')
        this.th = r.data.thresholds
        const a = await api.get('/risk/alerts')
        this.alerts = a.data.alerts || []
      } catch (e) { /* interceptor */ }
    },
  },
}
</script>
