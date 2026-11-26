<template>
  <div class="realname-auth">
    <van-nav-bar :title="t('realNameAuth.title')" left-arrow @click-left="$router.back()" />

    <!-- 认证状态 -->
    <div class="status-card">
      <div class="status-icon">
        <van-icon
          :name="statusIcon"
          size="48"
          :color="statusColor"
        />
      </div>
      <div class="status-text">{{ statusText }}</div>
      <div class="status-desc" v-if="statusDesc">{{ statusDesc }}</div>
    </div>

    <!-- 已认证信息展示 -->
    <div v-if="authStatus === 'verified'" class="info-card">
      <div class="info-row">
        <span class="info-label">{{ t('realNameAuth.real_name_label') }}</span>
        <span class="info-value">{{ authInfo.real_name }}</span>
      </div>
      <div class="info-row">
        <span class="info-label">{{ t('realNameAuth.id_card_label') }}</span>
        <span class="info-value">{{ maskIdCard(authInfo.id_card) }}</span>
      </div>
      <div class="info-row">
        <span class="info-label">{{ t('realNameAuth.verified_time_label') }}</span>
        <span class="info-value">{{ authInfo.verified_at }}</span>
      </div>
    </div>

    <!-- 认证表单 -->
    <template v-else-if="authStatus === 'unverified' || authStatus === 'rejected' || authStatus === 'none'">
      <!-- 认证须知 -->
      <div class="notice-card">
        <div class="notice-title">
          <van-icon name="info-o" size="15" color="var(--brand-primary-text)" />
          <span>{{ t('realNameAuth.notice_title') }}</span>
        </div>
        <ul class="notice-list">
          <li>{{ t('realNameAuth.notice_1') }}</li>
          <li>{{ t('realNameAuth.notice_2') }}</li>
          <li>{{ t('realNameAuth.notice_3') }}</li>
          <li>{{ t('realNameAuth.notice_4') }}</li>
          <li>{{ t('realNameAuth.notice_5') }}</li>
        </ul>
      </div>

      <van-form @submit="handleSubmit" ref="formRef">
        <van-cell-group inset style="margin-top: 12px">
          <van-field
            v-model="form.real_name"
            name="real_name"
            :label="t('realNameAuth.real_name_label')"
            :placeholder="t('realNameAuth.real_name_placeholder')"
            clearable
            :rules="[
              { required: true, message: t('realNameAuth.real_name_required') },
              { pattern: /^[\u4e00-\u9fa5]{2,10}$/, message: t('realNameAuth.real_name_invalid') }
            ]"
          />
          <van-field
            v-model="form.id_card"
            name="id_card"
            :label="t('realNameAuth.id_card_label')"
            :placeholder="t('realNameAuth.id_card_placeholder')"
            clearable
            maxlength="18"
            :rules="[
              { required: true, message: t('realNameAuth.id_card_required') },
              { pattern: /^\d{17}[\dXx]$/, message: t('realNameAuth.id_card_invalid') }
            ]"
          />
          <van-field
            v-model="form.mobile"
            name="mobile"
            type="tel"
            :label="t('realNameAuth.mobile_label')"
            :placeholder="t('realNameAuth.mobile_placeholder')"
            clearable
            maxlength="11"
            :rules="[
              { required: true, message: t('realNameAuth.mobile_required') },
              { pattern: /^1[3-9]\d{9}$/, message: t('realNameAuth.mobile_invalid') }
            ]"
          />
        </van-cell-group>
      </van-form>

      <div class="submit-bar">
        <van-button type="primary" block round native-type="submit" :loading="submitting" @click="handleSubmit">
          {{ t('realNameAuth.submit') }}
        </van-button>
      </div>
    </template>

    <!-- 审核中提示 -->
    <div v-else-if="authStatus === 'pending'" class="pending-tip">
        <van-loading size="24" color="var(--brand-primary-text)" />
      <span>{{ t('realNameAuth.pending_tip') }}</span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { showToast, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const formRef = ref(null)
const submitting = ref(false)
const authStatus = ref('unverified')
const authInfo = ref({})

const form = ref({
  real_name: '',
  id_card: '',
  mobile: ''
})

const statusMap = {
  unverified: { text: 'realNameAuth.status_unverified', icon: 'shield-o', color: 'var(--text-secondary)', desc: 'realNameAuth.status_unverified_desc' },
  none: { text: 'realNameAuth.status_unverified', icon: 'shield-o', color: 'var(--text-secondary)', desc: 'realNameAuth.status_unverified_desc' },
  pending: { text: 'realNameAuth.status_pending', icon: 'clock-o', color: 'var(--warning)', desc: 'realNameAuth.status_pending_desc' },
  verified: { text: 'realNameAuth.status_verified', icon: 'checked', color: 'var(--success)', desc: 'realNameAuth.status_verified_desc' },
  rejected: { text: 'realNameAuth.status_rejected', icon: 'clear', color: 'var(--danger)', desc: 'realNameAuth.status_rejected_desc' }
}

const statusText = computed(() => {
  const map = statusMap[authStatus.value] || statusMap.unverified
  return t(map.text)
})

const statusIcon = computed(() => {
  const map = statusMap[authStatus.value] || statusMap.unverified
  return map.icon
})

const statusColor = computed(() => {
  const map = statusMap[authStatus.value] || statusMap.unverified
  return map.color
})

const statusDesc = computed(() => {
  const map = statusMap[authStatus.value] || statusMap.unverified
  return t(map.desc)
})

const maskIdCard = (idCard) => {
  if (!idCard || idCard.length < 10) return idCard
  return idCard.substring(0, 6) + '********' + idCard.substring(14)
}

const handleSubmit = async () => {
  showLoadingToast({ message: t('realNameAuth.submitting'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/member/real_name_auth', {
      real_name: form.value.real_name,
      id_card: form.value.id_card,
      mobile: form.value.mobile
    })
    if (res.code === 200) {
      showToast(t('realNameAuth.submit_success'))
      await loadStatus()
    } else {
      showToast(res.msg || t('realNameAuth.submit_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    closeToast()
  }
}

const loadStatus = async () => {
  try {
    const res = await api.get('/member/auth_status')
    const data = res.data || {}
    authStatus.value = data.status || data.auth_status || 'unverified'
    authInfo.value = data.info || data || {}
  } catch (e) {
    // 默认未认证
  }
}

onMounted(() => {
  loadStatus()
})
</script>

<style scoped>
.realname-auth {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.status-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 30px 20px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.status-text {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-top: 10px;
}
.status-desc {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
  margin-top: 6px;
}

.notice-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.notice-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.notice-list {
  margin: 0;
  padding-left: 16px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.8;
}

.info-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.info-row:last-child { border-bottom: none; }
.info-label {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.info-value {
  font-size: var(--fs-md);
  color: var(--text-primary);
}

.submit-bar {
  padding: 20px 15px;
}

.pending-tip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 30px 20px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
</style>
