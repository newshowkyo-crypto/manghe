<template>
  <div class="address-edit">
    <van-nav-bar
      :title="isEdit ? t('addressEdit.title_edit') : t('addressEdit.title_add')"
      left-arrow
      @click-left="$router.back()"
    />

    <van-form @submit="handleSubmit" ref="formRef">
      <van-cell-group inset style="margin-top: 12px">
        <van-field
          v-model="form.name"
          name="name"
          :label="t('addressEdit.receiver_label')"
          :placeholder="t('addressEdit.receiver_placeholder')"
          :rules="[{ required: true, message: t('addressEdit.receiver_required') }]"
        />
        <van-field
          v-model="form.mobile"
          name="mobile"
          type="tel"
          :label="t('addressEdit.mobile_label')"
          :placeholder="t('addressEdit.mobile_placeholder')"
          :rules="[
            { required: true, message: t('addressEdit.mobile_required') },
            { pattern: /^1[3-9]\d{9}$/, message: t('addressEdit.mobile_invalid') }
          ]"
        />
        <van-field
          v-model="regionText"
          name="region"
          :label="t('addressEdit.region_label')"
          :placeholder="t('addressEdit.region_placeholder')"
          readonly
          is-link
          :rules="[{ required: true, message: t('addressEdit.region_required') }]"
          @click="showRegion = true"
        />
        <van-field
          v-model="form.detail"
          name="detail"
          :label="t('addressEdit.detail_label')"
          type="textarea"
          rows="2"
          autosize
          :placeholder="t('addressEdit.detail_placeholder')"
          :rules="[{ required: true, message: t('addressEdit.detail_required') }]"
        />
        <van-field name="is_default" :label="t('addressEdit.set_default')">
          <template #input>
            <van-switch v-model="form.is_default" size="20" />
          </template>
        </van-field>
      </van-cell-group>

      <div class="submit-bar">
        <van-button type="primary" block round native-type="submit" :loading="submitting">
          {{ isEdit ? t('addressEdit.save_changes') : t('addressEdit.save_address') }}
        </van-button>
      </div>
    </van-form>

    <!-- 省市区选择弹窗 -->
    <van-popup v-model:show="showRegion" position="bottom" round>
      <van-area
        :area-list="areaList"
        :value="form.area_code"
        @confirm="onRegionConfirm"
        @cancel="showRegion = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前保存地址的提示文案调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const route = useRoute()
const router = useRouter()

const isEdit = computed(() => !!route.query.id)
const formRef = ref(null)
const submitting = ref(false)
const showRegion = ref(false)

const form = ref({
  name: '',
  mobile: '',
  province: '',
  city: '',
  district: '',
  detail: '',
  area_code: '',
  is_default: false
})

const areaList = ref({
  province_list: {},
  city_list: {},
  county_list: {}
})

const regionText = computed(() => {
  const { province, city, district } = form.value
  if (!province) return ''
  return `${province} ${city || ''} ${district || ''}`.trim()
})

const onRegionConfirm = (selected) => {
  const [province, city, district] = selected
  form.value.province = province?.name || ''
  form.value.city = city?.name || ''
  form.value.district = district?.name || ''
  form.value.area_code = district?.code || city?.code || province?.code || ''
  showRegion.value = false
}

const loadDetail = async () => {
  const id = route.query.id
  if (!id) return
  try {
    const res = await api.get(`/address/detail/${id}`)
    const data = res.data || {}
    form.value = {
      name: data.name || '',
      mobile: data.mobile || data.phone || '',
      province: data.province || '',
      city: data.city || '',
      district: data.district || '',
      detail: data.detail || data.address || '',
      area_code: data.area_code || '',
      is_default: !!data.is_default
    }
  } catch (e) {
    // handled by interceptor
  }
}

const handleSubmit = async () => {
  submitting.value = true
  try {
    const payload = {
      name: form.value.name,
      mobile: form.value.mobile,
      province: form.value.province,
      city: form.value.city,
      district: form.value.district,
      detail: form.value.detail,
      area_code: form.value.area_code,
      is_default: form.value.is_default ? 1 : 0
    }

    let res
    if (isEdit.value) {
      res = await api.put(`/address/update/${route.query.id}`, payload)
    } else {
      res = await api.post('/address/create', payload)
    }

    if (res.code === 200) {
      showToast(isEdit.value ? t('addressEdit.modify_success') : t('addressEdit.add_success'))
      router.back()
    } else {
      showToast(res.msg || t('addressEdit.operation_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  loadDetail()
})
</script>

<style scoped>
.address-edit {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.submit-bar {
  padding: 20px 15px;
}
</style>
