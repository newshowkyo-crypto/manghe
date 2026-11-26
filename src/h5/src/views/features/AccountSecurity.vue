<template>
  <div class="account-security">
    <van-nav-bar :title="t('accountSecurity.title')" left-arrow @click-left="$router.back()" />

    <!-- 安全等级卡片 -->
    <div class="security-card">
      <div class="security-level">
        <div class="level-badge" :class="levelClass">
          {{ securityLevelText }}
        </div>
        <div class="level-desc">{{ securityLevelDesc }}</div>
      </div>
    </div>

    <!-- 安全设置列表 -->
    <van-cell-group inset style="margin-top: 12px">
      <van-cell
        :title="t('accountSecurity.bind_mobile')"
        :value="maskedMobile"
        is-link
        icon="phone-o"
        @click="goBindMobile"
      />
      <van-cell
        :title="t('accountSecurity.login_password')"
        :value="loginPasswordText"
        is-link
        icon="lock"
        @click="showPasswordDialog = true"
      />
      <van-cell
        :title="t('accountSecurity.pay_password')"
        :value="payPasswordText"
        is-link
        icon="gold-coin-o"
        @click="goSetPayPassword"
      />
    </van-cell-group>

    <!-- 安全建议 -->
    <div class="section-title-bar">
      <span class="section-title">{{ t('accountSecurity.security_suggestions') }}</span>
    </div>

    <div class="suggestion-list">
      <div
        class="suggestion-item"
        v-for="item in suggestions"
        :key="item.id"
      >
        <van-icon
          :name="item.done ? 'checked' : 'warning-o'"
          size="16"
          :color="item.done ? 'var(--success)' : 'var(--warning)'"
        />
        <div class="suggestion-text">{{ item.text }}</div>
        <van-tag :type="item.done ? 'success' : 'warning'" size="small">
          {{ item.done ? t('accountSecurity.done') : t('accountSecurity.pending') }}
        </van-tag>
      </div>
    </div>

    <!-- 修改密码弹窗 -->
    <van-popup v-model:show="showPasswordDialog" round position="bottom" :style="{ padding: '20px' }">
      <div class="password-dialog">
        <div class="dialog-title">{{ t('accountSecurity.change_password_title') }}</div>
        <van-form @submit="submitPassword">
          <van-field
            v-model="passwordForm.old_password"
            type="password"
            :label="t('accountSecurity.old_password')"
            :placeholder="t('accountSecurity.old_password_placeholder')"
            required
          />
          <van-field
            v-model="passwordForm.new_password"
            type="password"
            :label="t('accountSecurity.new_password')"
            :placeholder="t('accountSecurity.new_password_placeholder')"
            required
          />
          <van-field
            v-model="passwordForm.confirm_password"
            type="password"
            :label="t('accountSecurity.confirm_password')"
            :placeholder="t('accountSecurity.confirm_password_placeholder')"
            required
          />
          <div class="dialog-actions">
            <van-button plain block @click="showPasswordDialog = false">
              {{ t('commonPage.cancel') }}
            </van-button>
            <van-button type="primary" block native-type="submit" :loading="submittingPassword">
              {{ t('commonPage.confirm') }}
            </van-button>
          </div>
        </van-form>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const router = useRouter()
const security = ref({})

const maskedMobile = computed(() => {
  const mobile = security.value.mobile || security.value.phone || ''
  if (!mobile || mobile.length < 7) return mobile || t('accountSecurity.not_bound')
  return mobile.substring(0, 3) + '****' + mobile.substring(7)
})

const securityLevel = computed(() => {
  const s = security.value
  let score = 0
  if (s.mobile) score += 1
  if (s.has_login_password) score += 1
  if (s.has_pay_password) score += 1
  if (s.real_name_verified) score += 1
  return score
})

const securityLevelText = computed(() => {
  const level = securityLevel.value
  if (level >= 4) return t('accountSecurity.level_high')
  if (level >= 2) return t('accountSecurity.level_medium')
  return t('accountSecurity.level_low')
})

const securityLevelDesc = computed(() => {
  const level = securityLevel.value
  if (level >= 4) return t('accountSecurity.level_desc_high')
  if (level >= 2) return t('accountSecurity.level_desc_medium')
  return t('accountSecurity.level_desc_low')
})

const levelClass = computed(() => {
  const level = securityLevel.value
  if (level >= 4) return 'high'
  if (level >= 2) return 'medium'
  return 'low'
})

const loginPasswordText = computed(() => {
  return security.value.has_login_password ? t('accountSecurity.password_set') : t('accountSecurity.password_not_set')
})

const payPasswordText = computed(() => {
  return security.value.has_pay_password ? t('accountSecurity.password_set') : t('accountSecurity.password_not_set')
})

const suggestions = computed(() => {
  const s = security.value
  return [
    { id: 1, text: t('accountSecurity.suggestion_bind_mobile'), done: !!s.mobile },
    { id: 2, text: t('accountSecurity.suggestion_set_login_password'), done: !!s.has_login_password },
    { id: 3, text: t('accountSecurity.suggestion_set_pay_password'), done: !!s.has_pay_password },
    { id: 4, text: t('accountSecurity.suggestion_real_name'), done: !!s.real_name_verified },
    { id: 5, text: t('accountSecurity.suggestion_change_password'), done: false }
  ]
})

const goBindMobile = () => {
  showToast(t('accountSecurity.contact_service_to_bind'))
}

const showPasswordDialog = ref(false)
const passwordForm = ref({
  old_password: '',
  new_password: '',
  confirm_password: ''
})
const submittingPassword = ref(false)

const submitPassword = async () => {
  if (!passwordForm.value.old_password || !passwordForm.value.new_password) {
    showToast(t('accountSecurity.password_required'))
    return
  }
  if (passwordForm.value.new_password !== passwordForm.value.confirm_password) {
    showToast(t('accountSecurity.password_mismatch'))
    return
  }
  if (passwordForm.value.new_password.length < 6) {
    showToast(t('accountSecurity.password_too_short'))
    return
  }
  submittingPassword.value = true
  try {
    // 原版契约：/api/member/change_password
    const res = await api.post('/member/change_password', {
      old_password: passwordForm.value.old_password,
      new_password: passwordForm.value.new_password
    })
    if (res.code === 200 || res.code === 1) {
      showToast(t('accountSecurity.password_changed'))
      showPasswordDialog.value = false
      passwordForm.value = { old_password: '', new_password: '', confirm_password: '' }
      await loadData()
    } else {
      showToast(res.msg || t('accountSecurity.password_change_fail'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    submittingPassword.value = false
  }
}

const goSetPayPassword = () => {
  showToast(t('accountSecurity.set_pay_password_developing'))
}

const loadData = async () => {
  try {
    const res = await api.get('/member/security')
    security.value = res.data || {}
  } catch (e) {
    // ignore
  }
}

onMounted(loadData)
</script>

<style scoped>
.account-security {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.security-card {
  margin: 12px;
  padding: 20px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.security-level {
  display: flex;
  align-items: center;
  gap: 16px;
}
.level-badge {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: #fff;
}
.level-badge.high {
  background: var(--c-solid-success);
}
.level-badge.medium {
  background: var(--c-solid-warning);
}
.level-badge.low {
  background: var(--c-solid-danger);
}
.level-desc {
  font-size: var(--fs-md);
  color: var(--text-secondary);
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.suggestion-list {
  margin: 0 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.suggestion-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--divider);
}
.suggestion-item:last-child { border-bottom: none; }
.suggestion-text {
  flex: 1;
  font-size: var(--fs-sm);
  color: var(--text-primary);
}

.password-dialog {
  padding-bottom: 20px;
}
.dialog-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  text-align: center;
  margin-bottom: 16px;
}
.dialog-actions {
  display: flex;
  gap: 12px;
  margin-top: 16px;
}
</style>
