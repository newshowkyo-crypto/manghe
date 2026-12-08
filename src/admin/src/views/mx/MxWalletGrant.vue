<!-- LOOP-K N05（G-27）：运营补发入口 —— 只进开盒余额（balance_mx），来源 admin_grant；补发记录落统一钱包流水 -->
<template>
  <div class="mx-wallet-grant">
    <el-card style="margin-bottom: 14px">
      <template #header><b>余额补发（消费余额）</b></template>
      <el-alert type="info" :closable="false" style="margin-bottom: 12px"
        title="El abono solo entra al saldo de compra (no retirable). El saldo retirable no tiene abono. Autorice con wallet_grant.create / wallet_grant.list / wallet_grant.update en el grupo de permisos." />
      <el-form label-width="150px" style="max-width: 560px">
        <el-form-item label="会员 ID">
          <el-input-number v-model="form.member_id" :min="1" :step="1" style="width: 200px" />
        </el-form-item>
        <el-form-item label="金额（比索）">
          <el-input-number v-model="form.amount_比索" :min="0.01" :precision="2" :step="10" style="width: 200px" />
          <span class="hint">→ {{ Math.round((form.amount_比索 || 0) * 100) }} 分</span>
        </el-form-item>
        <el-form-item label="请输入理由 (obligatorio)">
          <el-input v-model="form.reason" type="textarea" :rows="2" maxlength="200" show-word-limit placeholder="5-200 caracteres" />
        </el-form-item>
        <el-form-item label="请求 ID">
          <el-input v-model="form.request_id" maxlength="100" placeholder="幂等键" style="width: 260px" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="granting" @click="grant">补发</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card style="margin-bottom: 14px">
      <template #header><b>限额</b></template>
      <el-form label-width="150px" style="max-width: 560px">
        <el-form-item label="单笔上限">
          <el-input-number v-model="limits.max_single_比索" :min="0.01" :precision="2" :step="100" />
          <span class="hint">比索</span>
        </el-form-item>
        <el-form-item label="单会员日上限">
          <el-input-number v-model="limits.max_daily_比索" :min="0.01" :precision="2" :step="100" />
          <span class="hint">比索</span>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="savingLimits" @click="saveLimits">保存限额</el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card>
      <template #header><b>注册 de abono</b></template>
      <el-form inline>
        <el-form-item label="会员"><el-input v-model="filters.member_id" style="width: 120px" /></el-form-item>
        <el-form-item label="操作人"><el-input v-model="filters.admin_id" style="width: 120px" /></el-form-item>
        <el-form-item label="日期（CDMX）"><el-input v-model="filters.date" placeholder="2026-11-26" style="width: 140px" /></el-form-item>
        <el-form-item><el-button @click="loadLogs">搜索</el-button></el-form-item>
      </el-form>
      <div style="margin-bottom: 8px"><b>筛选合计:</b> {{ (sumCents / 100).toFixed(2) }} MX$ · 共 {{ total }} 条</div>
      <el-table :data="logs" size="small">
        <el-table-column prop="id" label="ID" width="70" />
        <el-table-column prop="member_id" label="会员" width="90" />
        <el-table-column label="金额" width="120">
          <template #default="{ row }">{{ (row.amount_cents / 100).toFixed(2) }} 比索</template>
        </el-table-column>
        <el-table-column label="请输入理由" min-width="180">
          <template #default="{ row }">{{ metaOf(row).reason || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作人" width="120">
          <template #default="{ row }">{{ metaOf(row).admin_username || metaOf(row).admin_id || '—' }}</template>
        </el-table-column>
        <el-table-column prop="request_key" label="Solicitud" width="120" />
        <el-table-column prop="created_at" label="时间" width="170" />
      </el-table>
      <el-pagination v-if="total > filters.limit" layout="prev, pager, next" :total="total"
        :page-size="filters.limit" :current-page="filters.page" @current-change="changePage" style="margin-top: 10px" />
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'MxWalletGrant',
  data() {
    return {
      form: { member_id: undefined, amount_比索: undefined, reason: '', request_id: '' },
      limits: { max_single_比索: 500, max_daily_比索: 2000 },
      filters: { member_id: '', admin_id: '', date: '', page: 1, limit: 20 },
      logs: [], total: 0, sumCents: 0,
      granting: false, savingLimits: false,
    }
  },
  async mounted() {
    try { const r = await api.get('/wallet_grant/limits'); this.limits = { max_single_比索: r.data.max_single_cents / 100, max_daily_比索: r.data.max_daily_cents / 100 } } catch (e) { /* interceptor */ }
    this.loadLogs()
  },
  methods: {
    metaOf(row) { try { return JSON.parse(row.meta_json || '{}') } catch { return {} } },
    async grant() {
      if (!this.form.member_id || !this.form.amount_比索 || !this.form.request_id || (this.form.reason || '').trim().length < 5) {
        this.$message.error('请填写会员、金额, 请求 ID 与原因（至少 5 字）')
        return
      }
      this.granting = true
      try {
        await api.post('/wallet_grant', {
          member_id: this.form.member_id,
          amount_cents: Math.round(this.form.amount_比索 * 100), // G-03：后端契约=分；界面按主单位输入
          reason: (this.form.reason || '').trim(),
          request_id: this.form.request_id.trim(),
        })
        this.$message.success('补发已入账')
        this.loadLogs()
      } catch (e) { /* interceptor */ }
      this.granting = false
    },
    async saveLimits() {
      this.savingLimits = true
      try {
        await api.post('/wallet_grant/limits', {
          max_single_cents: Math.round(this.limits.max_single_比索 * 100),
          max_daily_cents: Math.round(this.limits.max_daily_比索 * 100),
        })
        this.$message.success('限额 guardados')
      } catch (e) { /* interceptor */ }
      this.savingLimits = false
    },
    async loadLogs() {
      try {
        const params = { page: this.filters.page, limit: this.filters.limit }
        if (this.filters.member_id) params.member_id = this.filters.member_id
        if (this.filters.admin_id) params.admin_id = this.filters.admin_id
        if (this.filters.date) params.date = this.filters.date
        const r = await api.get('/wallet_grant/logs', { params })
        this.logs = r.data.list; this.total = r.data.total; this.sumCents = r.data.sum_cents
      } catch (e) { /* interceptor */ }
    },
    changePage(p) { this.filters.page = p; this.loadLogs() },
  },
}
</script>

<style scoped>
.hint { color: #909399; margin-left: 8px; font-size: 12px; }
</style>
