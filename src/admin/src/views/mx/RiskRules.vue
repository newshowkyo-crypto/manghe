<template>
  <div class="risk-rules">
    <el-card>
      <template #header><b>MX 风控阈值</b>（三规则：新号首提比例 / 同源多号图 / 回收异常）</template>
      <el-form label-width="220px" style="max-width: 640px">
        <el-form-item label="首提/充值 比例阈值"><el-input-number v-model="th.first_withdraw_ratio" :step="0.05" :min="0.1" :max="2" /></el-form-item>
        <el-form-item label="新号天数"><el-input-number v-model="th.new_member_days" :min="1" :max="30" /></el-form-item>
        <el-form-item label="同源账号数阈值"><el-input-number v-model="th.same_source_limit" :min="2" :max="20" /></el-form-item>
        <el-form-item label="24h 回收次数阈值"><el-input-number v-model="th.recycle_count_24h" :min="3" :max="100" /></el-form-item>
        <el-form-item label="回收/开盒 比例阈值"><el-input-number v-model="th.recycle_open_ratio" :step="0.05" :min="0.1" :max="1" /></el-form-item>
        <el-form-item><el-button type="primary" @click="save">保存</el-button></el-form-item>
      </el-form>
    </el-card>
    <el-card style="margin-top: 14px">
      <template #header><b>告警列表（未读）</b>
        <el-button size="small" style="float:right" @click="unlock">解锁到期佣金</el-button>
      </template>
      <el-table :data="alerts" size="small">
        <el-table-column prop="type" label="规则" width="180" />
        <el-table-column prop="level" label="级别" width="90" />
        <el-table-column prop="member_id" label="会员" width="80" />
        <el-table-column prop="content" label="详情" />
        <el-table-column prop="created_at" label="时间" width="160" />
      </el-table>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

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
    async save() { try { await api.post('/risk/rules', this.th); this..success('已保存') } catch (e) {} },
    async unlock() { try { const r = await api.post('/agency/unlock-due'); this..success('settled=' + r.data.settled) } catch (e) {} },
  },
}
</script>
