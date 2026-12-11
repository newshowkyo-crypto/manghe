<template>
  <div class="address-edit">
    <van-nav-bar :title="isEdit ? t('addressEdit.title_edit') : t('addressEdit.title_add')" left-arrow @click-left="$router.back()" />
    <van-form ref="formRef" @submit="handleSubmit">
      <van-cell-group inset class="stacked" style="margin-top: 12px">
        <van-field v-model="form.name" name="name" :label="t('addressEdit.receiver_label')" :placeholder="t('addressEdit.receiver_placeholder')" :rules="[{ required: true, message: t('addressEdit.receiver_required') }]" />
        <van-field v-model="form.phone" name="phone" type="tel" :label="t('addressEdit.mobile_label')" :placeholder="t('addressEdit.mobile_placeholder')" :rules="phoneRules" />
        <van-field v-model="form.detail" name="detail" :label="t('addressEdit.detail_label')" :placeholder="t('addressEdit.detail_placeholder')" :rules="[{ required: true, message: t('addressEdit.detail_required') }]" />
        <van-field v-model="form.district" name="district" :label="t('addressEdit.district_label')" :placeholder="t('addressEdit.district_placeholder')" :rules="[{ required: true, message: t('addressEdit.district_required') }]" />
        <van-field v-model="form.postcode" name="postcode" type="text" maxlength="5" inputmode="numeric" :label="t('addressEdit.postcode_label')" :placeholder="t('addressEdit.postcode_placeholder')" :rules="postcodeRules" />
        <van-field v-model="form.city" name="city" :label="t('addressEdit.city_label')" :placeholder="t('addressEdit.city_placeholder')" :rules="[{ required: true, message: t('addressEdit.city_required') }]" />
        <van-field v-model="form.province" is-link readonly name="province" :label="t('addressEdit.province_label')" :placeholder="t('addressEdit.province_placeholder')" :rules="[{ required: true, message: t('addressEdit.province_required') }]" @click="showState = true" />
        <van-popup v-model:show="showState" position="bottom" round>
          <van-picker :columns="states" @confirm="onStateConfirm" @cancel="showState = false" />
        </van-popup>
        <van-field name="is_default" class="switch-row" :label="t('addressEdit.set_default')">
          <template #input><van-switch v-model="form.is_default" size="20" :aria-label="t('addressEdit.set_default')" /></template>
        </van-field>
      </van-cell-group>
      <div class="submit-bar"><van-button type="primary" block round native-type="submit" :loading="submitting">{{ isEdit ? t('addressEdit.save_changes') : t('addressEdit.save_address') }}</van-button></div>
    </van-form>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api, { userFacingMsg } from '../../utils/api'
import MX_STATES from '../../utils/mx-states'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const formRef = ref(null)
const submitting = ref(false)
const showState = ref(false)
const states = MX_STATES.map((state) => ({ text: state.label, value: state.value }))
const isEdit = computed(() => Boolean(route.params.id))
const form = ref({ name: '', phone: '', detail: '', district: '', postcode: '', city: '', province: '', is_default: false })
const phoneValid = (value) => {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length === 10 || (digits.length === 12 && digits.startsWith('52'))
}
const postcodeValid = (value) => /^\d{5}$/.test(String(value || ''))
const phoneRules = [{ required: true, message: t('addressEdit.mobile_required') }, { validator: phoneValid, message: t('addressEdit.mobile_invalid') }]
const postcodeRules = [{ required: true, message: t('addressEdit.postcode_required') }, { validator: postcodeValid, message: t('addressEdit.postcode_invalid') }]
const onStateConfirm = ({ selectedOptions }) => {
  const state = selectedOptions?.[0]
  if (state) form.value.province = state.text
  showState.value = false
}
const loadDetail = async () => {
  if (!isEdit.value) return
  try {
    const res = await api.get(`/address/detail/${route.params.id}`)
    const data = res.data || {}
    form.value = {
      name: data.consignee || '', phone: data.mobile || '', province: data.province || '', city: data.city || '',
      district: data.district || '', detail: data.detail || '', postcode: data.postcode || '', is_default: Boolean(data.is_default)
    }
  } catch {}
}
const handleSubmit = async () => {
  submitting.value = true
  try {
    const payload = { name: form.value.name, phone: form.value.phone, province: form.value.province, city: form.value.city, district: form.value.district, detail: form.value.detail, postcode: form.value.postcode, is_default: form.value.is_default ? 1 : 0 }
    const res = isEdit.value ? await api.put(`/address/update/${route.params.id}`, payload) : await api.post('/address/create', payload)
    if (res.code === 200) { showToast(isEdit.value ? t('addressEdit.modify_success') : t('addressEdit.add_success')); router.back() }
    else showToast(userFacingMsg(res.msg, 'addressEdit.operation_failed'))
  } catch {} finally { submitting.value = false }
}
onMounted(loadDetail)
</script>

<style scoped>
.address-edit { min-height: 100vh; background: var(--bg-page); padding-bottom: 80px; }
.submit-bar { padding: 20px 15px; }
/* 标签放在输入框上方：西语标签较长（Ciudad o municipio / Establecer como predeterminada），左侧标签列只有 6.2em，
 * 会被拆成 2–4 行、甚至在单词中间断行（predetermin / ada）；标签上移后输入框也拿到整行宽度 */
.stacked :deep(.van-cell) { flex-wrap: wrap; }
.stacked :deep(.van-field__label),
.stacked :deep(.van-cell__title) { flex: 1 0 100%; width: auto; max-width: none; margin-bottom: 2px; }
.stacked :deep(.van-cell__value) { flex: 1 0 100%; }
/* 右侧箭头（「Estado」选择行）不跟着换行：固定在该行输入框的右端 */
.stacked :deep(.van-cell__right-icon) { position: absolute; right: 16px; bottom: 15px; margin: 0; }
/* 「设为默认地址」是开关行：标签占满剩余宽度、开关靠右，不随上面几行上移 */
.stacked :deep(.van-cell.switch-row) { flex-wrap: nowrap; }
.stacked :deep(.switch-row .van-field__label) { flex: 1; width: auto; max-width: none; margin-bottom: 0; word-break: normal; }
.stacked :deep(.switch-row .van-cell__value) { flex: 0 0 auto; }
</style>
