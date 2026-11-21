<template>
  <div class="mx-rates">
    <el-card>
      <template #header><b>品类Tasa de reciclaje表（bps）</b>（变更留痕；刷新 = 同步到全部 MX 商品 mx_meta）</template>
      <el-form label-width="180px" style="max-width: 520px">
        <el-form-item v-for="(label, key) in LABELS" :key="key" :label="label">
          <el-input-number v-model="rates[key]" :min="1000" :max="10000" :step="100" />
          <span class="hint">{{ (rates[key] / 100).toFixed(2) }}%</span>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="saving" @click="save">保存</el-button>
          <el-button :loading="refreshing" @click="refresh">同步到商品</el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script>
import api from '../../utils/api'

const LABELS = { digital: '数字品 (digital)', dropship: '代采 (dropship)', stock: '自囤 (stock)', cash_direct: '现金直出券（固定 100%）' }

export default {
  name: 'MxRecycleRates',
  data() { return { rates: { digital: 9200, dropship: 8500, stock: 8000, cash_direct: 10000 }, LABELS, saving: false, refreshing: false } },
  async mounted() {
    try { const r = await api.get('/recycle/rates/list'); this.rates = r.data.rates } catch (e) { /* interceptor */ }
  },
  methods: {
    async save() {
      this.saving = true
      try { await api.post('/recycle/rates/update', { rates: this.rates }); this.$message.success('已保存（留痕）') } catch (e) { /* interceptor */ }
      this.saving = false
    },
    async refresh() {
      this.refreshing = true
      try { const r = await api.post('/recycle/rates/refresh', {}); this.$message.success(`已同步 ${r.data.refreshed} 个商品`) } catch (e) { /* interceptor */ }
      this.refreshing = false
    },
  },
}
</script>

<style scoped>
.hint { color: #999; font-size: 12px; margin-left: 8px; }
</style>
