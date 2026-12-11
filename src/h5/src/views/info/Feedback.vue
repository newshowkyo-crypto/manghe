<template>
  <div class="feedback">
    <van-nav-bar :title="$t('Feedback.title')" left-arrow @click-left="$router.back()" />

    <div class="scroll-container">
      <!-- 反馈表单 -->
      <van-form @submit="handleSubmit" ref="formRef">
        <van-cell-group inset style="margin-top: 12px">
          <!-- 反馈类型 -->
          <van-field
            v-model="typeText"
            name="type"
            :label="$t('Feedback.type_label')"
            :placeholder="$t('Feedback.type_placeholder')"
            readonly
            is-link
            :rules="[{ required: true, message: $t('Feedback.type_required') }]"
            @click="showTypePicker = true"
          />
          <!-- 反馈内容 -->
          <van-field
            v-model="form.content"
            name="content"
            :label="$t('Feedback.content_label')"
            type="textarea"
            rows="4"
            autosize
            maxlength="500"
            show-word-limit
            :placeholder="$t('Feedback.content_placeholder')"
            :rules="[
              { required: true, message: $t('Feedback.content_required') },
              { min: 5, message: $t('Feedback.content_min_length') }
            ]"
          />
          <!-- 截图：选图后立即上传，提交时只带上传成功的地址 -->
          <van-field :label="$t('Feedback.upload_images')">
            <template #input>
              <van-uploader
                v-model="form.images"
                :max-count="3"
                :max-size="5 * 1024 * 1024"
                :upload-text="$t('Feedback.upload_text')"
                :after-read="afterRead"
                @oversize="onOversize"
              />
            </template>
          </van-field>
        </van-cell-group>

        <div class="submit-bar">
          <van-button type="primary" block round native-type="submit" :loading="submitting">
            {{ $t('Feedback.submit') }}
          </van-button>
        </div>
      </van-form>

      <!-- 历史反馈记录 -->
      <div class="section-title-bar">
        <span class="section-title">{{ $t('Feedback.history_title') }}</span>
      </div>

      <div v-if="historyLoading" class="skeleton-wrap">
        <div class="skeleton-card" v-for="i in 3" :key="i">
          <div class="skeleton-line skeleton"></div>
          <div class="skeleton-line short skeleton"></div>
        </div>
      </div>

      <van-empty v-else-if="!historyList.length" :description="$t('Feedback.no_history')" />

      <div v-else class="history-list">
        <div class="history-card" v-for="item in historyList" :key="item.id">
          <div class="history-header">
            <span class="history-type">{{ typeLabel(item.type) }}</span>
            <van-tag :type="statusType(item.status)" size="small">
              {{ statusText(item.status) }}
            </van-tag>
          </div>
          <div class="history-content">{{ item.content }}</div>
          <div class="history-time">{{ formatTime(item.created_at || item.created_time) }}</div>
          <div class="history-reply" v-if="item.reply">
            <div class="reply-label">{{ $t('Feedback.official_reply') }}</div>
            <div class="reply-content">{{ item.reply }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 反馈类型选择弹窗 -->
    <van-popup v-model:show="showTypePicker" position="bottom" round>
      <van-picker
        :columns="typeColumns"
        @confirm="onTypeConfirm"
        @cancel="showTypePicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { showToast, showLoadingToast, closeToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api, { userFacingMsg } from '../../utils/api'

const { t } = useI18n()
const formRef = ref(null)
const submitting = ref(false)
const showTypePicker = ref(false)
const typeText = ref('')
const historyLoading = ref(false)
const historyList = ref([])

// 联系方式不再采集：提交接口不保存它，采集了也到不了运营手里
const form = ref({
  type: '',
  content: '',
  images: []
})

// 反馈类型是固定的四类，文字走语言包（接口的类型表没有维护入口，一直是空的，不能依赖它）
const typeList = computed(() => [
  { value: 'bug', text: t('Feedback.type_bug') },
  { value: 'feature', text: t('Feedback.type_feature') },
  { value: 'experience', text: t('Feedback.type_experience') },
  { value: 'other', text: t('Feedback.type_other') }
])
const typeColumns = computed(() => typeList.value.map(({ value, text }) => ({ value, text })))

const typeLabel = (type) => typeList.value.find((item) => item.value === type)?.text || type || t('Feedback.type_other')

const statusType = (status) => {
  const map = { 0: 'default', 1: 'warning', 2: 'success', 3: 'danger' }
  return map[status] || 'default'
}

const statusText = (status) => {
  const map = { 0: t('Feedback.status_pending'), 1: t('Feedback.status_processing'), 2: t('Feedback.status_replied'), 3: t('Feedback.status_closed') }
  return map[status] || t('Feedback.status_unknown')
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const onOversize = () => {
  showToast(t('Feedback.image_size_limit'))
}

// 选图后立即上传到 /upload/image（类型与大小校验由接口负责）；失败的图提交时自动跳过
const afterRead = async (item) => {
  const files = Array.isArray(item) ? item : [item]
  for (const file of files) {
    file.status = 'uploading'
    file.message = t('Feedback.submitting')
    try {
      const body = new FormData()
      body.append('file', file.file)
      const res = await api.post('/upload/image', body, { timeout: 30000 })
      if (res?.code === 200 && res.data?.url) {
        file.url = res.data.url
        file.status = 'done'
        file.message = ''
      } else {
        file.status = 'failed'
        file.message = t('common.network_error')
      }
    } catch (e) {
      // 失败提示由请求层给出
      file.status = 'failed'
      file.message = t('common.network_error')
    }
  }
}

const onTypeConfirm = ({ selectedOptions }) => {
  const opt = selectedOptions?.[0]
  if (opt) {
    form.value.type = opt.value
    typeText.value = opt.text
  }
  showTypePicker.value = false
}

const handleSubmit = async () => {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (form.value.images.some((img) => img.status === 'uploading')) {
    showToast(t('Feedback.submitting'))
    return
  }

  showLoadingToast({ message: t('Feedback.submitting'), forbidClick: true, duration: 0 })
  submitting.value = true
  try {
    // 原版契约：/api/complaint_api/submit 提交反馈（订单号可选，意见反馈不要求关联订单）
    const payload = {
      type: form.value.type,
      content: form.value.content,
      images: form.value.images.filter((img) => img.url).map((img) => img.url)
    }
    const res = await api.post('/complaint_api/submit', payload)
    if (res.code === 200 || res.code === 1) {
      showToast(t('Feedback.submit_success'))
      form.value = { type: '', content: '', images: [] }
      typeText.value = ''
      loadHistory()
    } else {
      showToast(userFacingMsg(res.msg, 'Feedback.submit_fail'))
    }
  } catch (e) {
    // 失败提示由请求层给出
  } finally {
    submitting.value = false
    closeToast()
  }
}

const loadHistory = async () => {
  historyLoading.value = true
  try {
    // 原版契约：/api/complaint_api/my_list 返回反馈历史
    const res = await api.get('/complaint_api/my_list')
    const data = res.data || {}
    historyList.value = data.list || data.items || data || []
    if (!Array.isArray(historyList.value)) {
      historyList.value = []
    }
  } catch (e) {
    // 历史记录加载失败时不打断提交
    historyList.value = []
  } finally {
    historyLoading.value = false
  }
}

onMounted(() => {
  loadHistory()
})
</script>

<style scoped>
.feedback {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: 20px;
}

.submit-bar {
  padding: 20px 15px;
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.skeleton-wrap { padding: 0 12px; }
.skeleton-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.history-list { padding: 0 12px; }
.history-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.history-type {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--brand-primary-text);
}
.history-content {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.6;
  margin-bottom: 8px;
  word-break: break-word;
}
.history-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.history-reply {
  margin-top: 10px;
  padding: 10px;
  background: var(--bg-muted);
  border-radius: var(--radius-md);
}
.reply-label {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
  margin-bottom: 4px;
}
.reply-content {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  line-height: 1.6;
}
</style>
