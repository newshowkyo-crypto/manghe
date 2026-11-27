<template><section class="mxpage">
  <h2>Parámetros del sistema MX</h2>

  <el-card class="block">
    <template #header><b>Envío</b>（umbrales y flete en centavos; entrega en días）</template>
    <el-form inline label-width="180px">
      <el-form-item label="Envío gratis desde (centavos)"><el-input-number v-model="shipping.free_threshold_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="Flete (centavos)"><el-input-number v-model="shipping.freight_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="Entrega mínima (días)"><el-input-number v-model="shipping.eta_days_min" :min="0" /></el-form-item>
      <el-form-item label="Entrega máxima (días)"><el-input-number v-model="shipping.eta_days_max" :min="0" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingShipping" @click="saveShipping">Guardar envío</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>Retiros</b>（comisión, mínimo y umbral de verificación de identidad; centavos）</template>
    <el-form inline label-width="220px">
      <el-form-item label="Comisión (centavos)"><el-input-number v-model="cashout.fee_cents" :min="0" :step="100" /></el-form-item>
      <el-form-item label="Retiro mínimo (centavos)"><el-input-number v-model="cashout.min_cents" :min="0" :step="1000" /></el-form-item>
      <el-form-item label="Umbral de identidad (centavos, máx. 200000)"><el-input-number v-model="cashout.kyc_threshold_cents" :min="0" :max="200000" :step="10000" /></el-form-item>
      <el-form-item label="Validar dígito verificador CLABE"><el-switch v-model="cashout.clabe_check_digit" :active-value="true" :inactive-value="false" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingCashout" @click="saveCashout">Guardar retiros</el-button></el-form-item>
    </el-form>
  </el-card>

  <el-card class="block">
    <template #header><b>Banners</b>（proporción del carrusel; p. ej. "16 / 9"）</template>
    <el-form inline label-width="180px">
      <el-form-item label="Proporción"><el-input v-model="ratio" placeholder="16 / 9" style="width:140px" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingRatio" @click="saveRatio">Guardar proporción</el-button></el-form-item>
    </el-form>
    <div class="hint">Los banners se editan en «Banners Home»; aquí solo la proporción del carrusel.</div>
  </el-card>

  <el-card class="block">
    <template #header><b>Atención al cliente</b>（WhatsApp; vacío = sin entrada）</template>
    <el-form inline label-width="180px">
      <el-form-item label="WhatsApp"><el-input v-model="whatsapp" placeholder="55 1234 5678" style="width:200px" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="savingService" @click="saveService">Guardar</el-button></el-form-item>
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
<style scoped>.mxpage{padding:16px}.block{margin-bottom:16px}.hint{color:#909399;font-size:12px}</style>
