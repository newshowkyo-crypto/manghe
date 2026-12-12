<template>
  <div class="account-security">
    <van-nav-bar :title="t('accountSecurity.title')" left-arrow @click-left="$router.back()" />

    <!-- 安全设置列表 -->
    <van-cell-group inset style="margin-top: 12px">
      <van-cell
        :title="t('accountSecurity.bind_mobile')"
        :value="maskedMobile"
        icon="phone-o"
      />
      <van-cell
        :title="t('accountSecurity.login_password')"
        :value="loginPasswordText"
        is-link
        icon="lock"
        @click="openPasswordDialog"
      />
      <!-- N24（G-55/红线 8）：自助排除入口（只进不出，页面内无解除按钮） -->
      <van-cell
        :title="t('selfExclusion.title')"
        is-link
        icon="warning-o"
        @click="$router.push('/features/selfExclusion')"
      />
      <!-- N25（G-56）：客服入口——后台配置了 WhatsApp 号码才显示 -->
      <van-cell
        v-if="waLink"
        :title="t('onlineService.whatsapp_service')"
        is-link
        icon="chat-o"
        @click="openWhatsApp"
      />
    </van-cell-group>

    <!-- 设置/修改密码弹窗 -->
    <van-popup v-model:show="showPasswordDialog" round position="bottom" :style="{ padding: '20px' }">
      <div class="password-dialog">
        <div class="dialog-title">{{ hasPassword ? t('accountSecurity.change_password_title') : t('accountSecurity.set_password_title') }}</div>
        <van-form @submit="submitPassword">
          <van-field
            v-if="hasPassword"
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
          <!-- 密码规则提示：跟在「新密码」输入框后面（此前挂在列表下方，看不出说的是哪一项） -->
          <div class="password-hint">{{ t('accountSecurity.password_rule') }}</div>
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
import api, { userFacingMsg } from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const router = useRouter()
const security = ref({})
const hasPassword = computed(() => security.value.has_password === 1)

const maskedMobile = computed(() => {
  const mobile = security.value.mobile || security.value.phone || ''
  if (!mobile || mobile.length < 7) return mobile || t('accountSecurity.not_bound')
  return mobile.substring(0, 3) + '****' + mobile.substring(7)
})

const loginPasswordText = computed(() => {
  return hasPassword.value ? t('accountSecurity.password_set') : t('accountSecurity.password_not_set')
})

const showPasswordDialog = ref(false)
const passwordForm = ref({
  old_password: '',
  new_password: '',
  confirm_password: ''
})
const submittingPassword = ref(false)

const openPasswordDialog = () => {
  passwordForm.value = { old_password: '', new_password: '', confirm_password: '' }
  showPasswordDialog.value = true
}

const submitPassword = async () => {
  if (hasPassword.value && !passwordForm.value.old_password) {
    showToast(t('accountSecurity.password_required'))
    return
  }
  if (!passwordForm.value.new_password) {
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
    if (!hasPassword.value) {
      // N18/G-59：首次设置密码（凭当前令牌，不需要旧密码）——成功后用返回的新令牌替换，保持登录
      const res = await api.post('/member/set_password', { new_password: passwordForm.value.new_password })
      if (res.code === 200 && res.data && res.data.token) {
        localStorage.setItem('token', res.data.token)
        showToast(t('accountSecurity.password_set_ok'))
        showPasswordDialog.value = false
        passwordForm.value = { old_password: '', new_password: '', confirm_password: '' }
        await loadData()
      } else {
        showToast(userFacingMsg(res.msg, 'common.operation_fail'))
      }
    } else {
      // 修改密码（需要旧密码；该接口不返回令牌——旧令牌随即失效，主动退出登录让用户用新密码重登）
      const res = await api.post('/member/change_password', {
        old_password: passwordForm.value.old_password,
        new_password: passwordForm.value.new_password
      })
      if (res.code === 200 || res.code === 1) {
        localStorage.removeItem('token')
        showToast(t('accountSecurity.password_changed_relogin'))
        showPasswordDialog.value = false
        setTimeout(() => { router.push('/login') }, 800)
      } else {
        showToast(userFacingMsg(res.msg, 'accountSecurity.password_change_fail'))
      }
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    submittingPassword.value = false
  }
}

const loadData = async () => {
  try {
    const res = await api.get('/member/security')
    security.value = res.data || {}
  } catch (e) {
    // ignore
  }
}

// N25（G-56）：客服 WhatsApp——读同一份配置；配置了才显示，新窗口打开
const waLink = ref('')
function normalizeWhatsApp(raw) {
  const digits = String(raw || '').replace(/[\s\-()+]/g, '')
  if (!/^\d+$/.test(digits)) return null
  if (/^52\d{10}$/.test(digits)) return '521' + digits.slice(2)
  if (/^\d{10}$/.test(digits)) return '521' + digits
  return null
}
const openWhatsApp = () => {
  if (waLink.value) window.open(waLink.value, '_blank', 'noopener,noreferrer')
}

const loadServiceConfig = async () => {
  try {
    const res = await api.get('/common/get_config/service')
    const n = normalizeWhatsApp((res.data || {}).whatsapp)
    waLink.value = n ? 'https://wa.me/' + n : ''
  } catch (e) { /* 未配置时无入口 */ }
}

onMounted(() => {
  loadData()
  loadServiceConfig()
})
</script>

<style scoped>
.account-security {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.password-hint {
  margin: -4px 16px 12px;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}

.password-dialog { padding-bottom: calc(12px + env(safe-area-inset-bottom)); }
.password-dialog :deep(.van-field) { flex-direction: column; gap: 6px; }
.password-dialog :deep(.van-field__label) { width: auto; font-weight: 600; }
.password-dialog :deep(.van-field__body) { min-height: 40px; }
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
