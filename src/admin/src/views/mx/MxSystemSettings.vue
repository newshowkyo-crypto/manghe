<template><section class="mxpage">
  <h2>MX 系统参数</h2>

  <el-card class="block">
    <template #header><b>发货</b>（阈值与运费，单位分；时效按天）</template>
    <el-form inline label-width="180px">
      <el-form-item label="免运费门槛（分)"><el-input-number v-model="shipping.free_threshold_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="运费（分)"><el-input-number v-model="shipping.freight_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="最短时效（天）"><el-input-number v-model="shipping.eta_days_min" :min="0" /></el-form-item>
      <el-form-item label="最长时效（天）"><el-input-number v-model="shipping.eta_days_max" :min="0" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingShipping" @click="saveShipping">保存发货</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>出金</b>（手续费、最低额与实名门槛；单位分）</template>
    <el-form inline label-width="220px">
      <el-form-item label="手续费（分)"><el-input-number v-model="cashout.fee_cents" :min="0" :step="100" /></el-form-item>
      <el-form-item label="单笔最低出金（分)"><el-input-number v-model="cashout.min_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="实名验证门槛（分，上限 200000）"><el-input-number v-model="cashout.kyc_threshold_cents" :min="0" :max="200000" :step="10000" /></el-form-item>
      <el-form-item label="校验 CLABE 校验位"><el-switch v-model="cashout.clabe_check_digit" :active-value="true" :inactive-value="false" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingCashout" @click="saveCashout">保存出金</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>轮播</b>（比例，如 "16 / 9"）</template>
    <el-form inline label-width="180px">
      <el-form-item label="比例"><el-input v-model="ratio" placeholder="16 / 9" style="width:140px" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingRatio" @click="saveRatio">保存比例</el-button></el-form-item>
    </el-form>
    <div class="hint">轮播图在「首页轮播」编辑；此处仅配置比例.</div>
  </el-card>

  <el-card class="block">
    <template #header><b>客服</b>（WhatsApp；留空不展示）</template>
    <el-form inline label-width="180px">
      <el-form-item label="WhatsApp"><el-input v-model="whatsapp" placeholder="55 1234 5678" style="width:200px" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingService" @click="saveService">保存</el-button></el-form-item>
    </el-form>
  </el-card>
</section></template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const shipping = ref({ free_threshold_cents: 50000, freight_cents: 12000, eta_days_min: 2, eta_days_max: 5 })
const cashout = ref({ fee_cents: 1500, min_cents: 20000, kyc_threshold_cents: 200000, clabe_check_digit: true })
const ratio = ref('16 / 9')
const whatsapp = ref('')
const savingShipping = ref(false); const savingCashout = ref(false); const savingRatio = ref(false); const savingService = ref(false)

const load = async () => {
  try { const r = await api.get('/settings/shipping'); shipping.value = { ...shipping.value, ...r.data } } catch (e) { /* interceptor */ }
  try { const r = await api.get('/settings/cashout'); cashout.value = { ...cashout.value, ...r.data } } catch (e) { /* interceptor */ }
  try { const r = await api.get('/settings/banner_ratio'); ratio.value = (r.data && r.data.ratio) || '16 / 9' } catch (e) { /* interceptor */ }
  try { const r = await api.get('/mx/service_config'); whatsapp.value = (r.data && r.data.whatsapp) || '' } catch (e) { /* interceptor */ }
}
const saveShipping = async () => {
  savingShipping.value = true
  try { await api.post('/settings/shipping', shipping.value) } catch (e) { /* interceptor */ }
  savingShipping.value = false
}
const saveCashout = async () => {
  savingCashout.value = true
  try { await api.post('/settings/cashout', cashout.value) } catch (e) { /* interceptor */ }
  savingCashout.value = false
}
const saveRatio = async () => {
  savingRatio.value = true
  try { await api.post('/settings/banner_ratio', { ratio: ratio.value }) } catch (e) { /* interceptor */ }
  savingRatio.value = false
}
const saveService = async () => {
  savingService.value = true
  try { await api.post('/mx/service_config', { whatsapp: whatsapp.value }) } catch (e) { /* interceptor */ }
  savingService.value = false
}
onMounted(load)
</script>
<style scoped>.mxpage{padding:16px}.block{margin-bottom:16px}.hint{color:var(--el-text-color-secondary);font-size:12px}</style>
