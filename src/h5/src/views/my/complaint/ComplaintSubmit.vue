<!-- 原版页面路径: /pages/my/complaint/submit -->
<template>
  <div class="complaint-submit">
    <van-nav-bar :title="$t('ComplaintSubmit.title')" left-arrow @click-left="$router.back()" />

    <van-form @submit="onSubmit">
      <van-cell-group inset :title="$t('ComplaintSubmit.order_info')">
        <van-field
          v-model="form.order_no"
          :label="$t('ComplaintSubmit.order_no_label')"
          :placeholder="$t('ComplaintSubmit.order_no_placeholder')"
          required
          :rules="[{ required: true, message: $t('ComplaintSubmit.order_no_required') }]"
        />
      </van-cell-group>

      <van-cell-group inset :title="$t('ComplaintSubmit.type_title')">
        <van-field name="type" :label="$t('ComplaintSubmit.type_label')">
          <template #input>
            <van-radio-group v-model="form.type" direction="horizontal">
              <van-radio :name="1">{{ $t('ComplaintSubmit.type_quality') }}</van-radio>
              <van-radio :name="2">{{ $t('ComplaintSubmit.type_delivery') }}</van-radio>
              <van-radio :name="3">{{ $t('ComplaintSubmit.type_desc') }}</van-radio>
              <van-radio :name="4">{{ $t('ComplaintSubmit.type_other') }}</van-radio>
            </van-radio-group>
          </template>
        </van-field>
      </van-cell-group>

      <van-cell-group inset :title="$t('ComplaintSubmit.amount_title')">
        <van-field
          v-model="form.amount"
          :label="$t('ComplaintSubmit.amount_label')"
          type="number"
          :placeholder="$t('ComplaintSubmit.amount_placeholder')"
          required
          :rules="[{ required: true, message: $t('ComplaintSubmit.amount_required') }]"
        />
      </van-cell-group>

      <van-cell-group inset :title="$t('ComplaintSubmit.reason_title')">
        <van-field
          v-model="form.reason"
          :label="$t('ComplaintSubmit.reason_label')"
          :placeholder="$t('ComplaintSubmit.reason_placeholder')"
          required
          :rules="[{ required: true, message: $t('ComplaintSubmit.reason_required') }]"
        />
      </van-cell-group>

      <van-cell-group inset :title="$t('ComplaintSubmit.desc_title')">
        <van-field
          v-model="form.description"
          :label="$t('ComplaintSubmit.desc_label')"
          type="textarea"
          rows="3"
          :placeholder="$t('ComplaintSubmit.desc_placeholder')"
          required
          :rules="[{ required: true, message: $t('ComplaintSubmit.desc_required') }]"
        />
      </van-cell-group>

      <van-cell-group inset :title="$t('ComplaintSubmit.image_title')">
        <van-field name="uploader">
          <template #input>
            <van-uploader
              v-model="fileList"
              :max-count="3"
              :max-size="5 * 1024 * 1024"
              @oversize="onOversize"
            />
          </template>
        </van-field>
      </van-cell-group>

      <div class="submit-btn">
        <van-button type="primary" round block native-type="submit" :loading="submitting">
          {{ $t('ComplaintSubmit.submit_btn') }}
        </van-button>
      </div>
    </van-form>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../../utils/originalApi'

const { t } = useI18n()
const router = useRouter()
const submitting = ref(false)
const fileList = ref([])
const form = ref({
  order_no: '',
  type: 1,
  amount: '',
  reason: '',
  description: ''
})

const onOversize = () => {
  showToast(t('ComplaintSubmit.oversize_tip'))
}

const onSubmit = async () => {
  submitting.value = true
  try {
    const res = await originalApi.post('/complaint_api/submit', {
      ...form.value,
      images: fileList.value.map(f => f.url).filter(Boolean)
    })
    showToast(t('ComplaintSubmit.submit_success'))
    router.back()
  } catch (e) {
    // handled by interceptor
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.complaint-submit {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.submit-btn {
  padding: 20px 16px;
}
</style>
