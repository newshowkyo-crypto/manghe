<template>
  <div class="mx-rates">
    <el-card>
      <template #header><b>分品类回购率（bps）</b> （含历史；同步将应用于整个商品目录 MX)</template>
      <el-form label-width="180px" style="max-width: 520px">
        <el-form-item v-for="(label, key) in LABELS" :key="key" :label="label">
          <el-input-number v-model="rates[key]" :min="8000" :max="9200" :step="100" />
          <span class="hint">{{ (rates[key] / 100).toFixed(2) }}%</span>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="saving" @click="save">保存</el-button>
          <el-button :loading="refreshing" @click="refresh">同步到商品目录</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

const LABELS = { digital: '数字', dropship: '供应商代发', stock: '自有库存', cash_direct: '直接现金 (9000)' }

export default {
  name: 'MxRecycleRates',
  data() { return { rates: { digital: 9200, dropship: 8500, stock: 8000, cash_direct: 9000 }, LABELS, saving: false, refreshing: false } },
  async mounted() {
    try { const r = await api.get('/recycle/rates/list'); this.rates = r.data.rates } catch (e) { /* interceptor */ }
  },
  methods: {
    async save() {
      this.saving = true
      try { await api.post('/recycle/rates/update', { rates: this.rates }); this.$message.success('已保存 (con historial)') } catch (e) { /* interceptor */ }
      this.saving = false
    },
    async refresh() {
      this.refreshing = true
      try { const r = await api.post('/recycle/rates/refresh', {}); this.$message.success(`已同步： ${r.data.refreshed}`) } catch (e) { /* interceptor */ }
      this.refreshing = false
    },
  },
}
</script>

<style scoped>
.hint { color: #999; font-size: 12px; margin-left: 8px; }
</style>
