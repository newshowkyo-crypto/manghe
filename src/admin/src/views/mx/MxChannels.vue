<template>
  <div class="mx-channels">
    <el-card>
      <template #header><b>MX 支付通道配置</b>（红线：OXXO 仅充值；SPEI 上限 MX$8,000）</template>
      <el-table :data="channels" v-loading="loading">
        <el-table-column prop="channel" label="通道" width="120" />
        <el-table-column label="启用状态" width="100">
          <template #default="{ row }"><el-switch v-model="row.enabled" /></template>
        </el-table-column>
        <el-table-column label="单笔下限（分）" width="170">
          <template #default="{ row }"><el-input-number v-model="row.min_mx" :min="1000" :step="1000" size="small" /></template>
        </el-table-column>
        <el-table-column label="单笔上限（分）" width="190">
          <template #default="{ row }">
            <el-input-number v-model="row.max_mx" :min="row.max_mx || 1000" :step="100000" size="small" :disabled="!row.max_mx" />
            <span v-if="!row.max_mx" class="hint">不限</span>
          </template>
        </el-table-column>
        <el-table-column prop="deposit_only" label="仅充值" width="90" />
      </el-table>
      <div style="margin-top: 12px">
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </div>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

export default {
  name: 'MxChannels',
  data() { return { channels: [], loading: false, saving: false } },
  async mounted() { this.load() },
  methods: {
    async load() {
      this.loading = true
      try { const r = await api.get('/mxpsp/channels/list'); this.channels = r.data.channels } catch (e) { /* interceptor 通报 */ }
      this.loading = false
    },
    async save() {
      this.saving = true
      try { await api.post('/mxpsp/channels/update', { channels: this.channels }); this.$message.success('已保存') } catch (e) { /* interceptor */ }
      this.saving = false
    },
  },
}
</script>

<style scoped>
.hint { color: var(--el-text-color-secondary); font-size: 12px; margin-left: 6px; }
</style>
