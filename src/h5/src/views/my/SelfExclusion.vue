<template>
  <div class="self-exclusion">
    <van-nav-bar :title="t('selfExclusion.title')" left-arrow @click-left="$router.back()" />

    <div class="notice-card">
      <div class="notice-text">{{ t('selfExclusion.consequence') }}</div>
    </div>

    <van-cell-group inset style="margin-top: 12px">
      <van-cell
        v-for="opt in options"
        :key="opt.value"
        :title="t(opt.label)"
        clickable
        :class="{ selected: period === opt.value }"
        @click="period = opt.value"
      >
        <template #right-icon>
          <van-icon :name="period === opt.value ? 'checked' : 'circle'" :color="period === opt.value ? 'var(--brand-primary-text)' : 'var(--text-secondary)'" />
        </template>
      </van-cell>
    </van-cell-group>

    <div class="confirm-area">
      <van-button type="danger" block round :loading="submitting" :disabled="!period" @click="showConfirm = true">
        {{ t('selfExclusion.confirm_btn') }}
      </van-button>
    </div>

    <van-dialog
      v-model:show="showConfirm"
      :title="t('selfExclusion.confirm_title')"
      :message="t('selfExclusion.consequence')"
      :confirmButtonText="t('selfExclusion.confirm_yes')"
      :cancelButtonText="t('common.cancel')"
      show-cancel-button
      @confirm="submit"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showSuccessToast } from 'vant'
import api, { userFacingMsg } from '../../utils/api'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const router = useRouter()

const options = [
  { value: '30d', label: 'selfExclusion.30d' },
  { value: '90d', label: 'selfExclusion.90d' },
  { value: 'permanent', label: 'selfExclusion.permanent' },
]

const period = ref('')
const submitting = ref(false)
const showConfirm = ref(false)

async function submit() {
  submitting.value = true
  try {
    const r = await api.post('/member/self_exclusion', { period: period.value })
    if (r.code === 200) {
      // 排除一生效即无法通过鉴权：主动清除本地登录态，回到登录页
      localStorage.removeItem('token')
      showSuccessToast(t('selfExclusion.done'))
      setTimeout(() => router.push('/login'), 900)
    } else {
      showToast(userFacingMsg(r.msg, 'common.operation_fail'))
    }
  } catch (e) { /* 拦截器处理 */ }
  submitting.value = false
}
</script>

<style scoped>
.self-exclusion { min-height: 100vh; background: var(--bg-page); padding-bottom: 24px; }
.notice-card { margin: 12px; padding: 16px; background: var(--bg-card-solid); border-radius: 12px; box-shadow: var(--shadow-card); }
.notice-text { font-size: 14px; line-height: 1.6; color: var(--text-primary); }
.confirm-area { margin: 20px 12px 0; }
:deep(.van-cell.selected) { background: var(--bg-subtle); }
</style>
