<template>
  <div class="login">
    <van-nav-bar :title="$t('login.title')" />
    <div class="login-form">
      <!-- H05：验证码 / 账密 双 tab（账密 tab 字节保留） -->
      <van-tabs v-model:active="tab" shrink>
        <van-tab :title="$t('login.tab_sms')">
          <van-cell-group inset style="margin-top: 12px">
            <van-field v-model="smsMobile" :label="$t('login.phone')" :placeholder="$t('login.phone_placeholder')" />
            <van-field v-model="smsCode" center clearable :label="$t('login.sms_code')" placeholder="123456">
              <template #button>
                <van-button size="small" type="primary" :disabled="cooldown > 0" @click="sendCode">
                  {{ cooldown > 0 ? cooldown + 's' : $t('login.send_code') }}
                </van-button>
              </template>
            </van-field>
            <van-checkbox v-model="smsAdult" shape="square" style="padding: 8px 16px">
              <span style="font-size: 12px">{{ $t('login.adult_confirm') }}</span>
            </van-checkbox>
          </van-cell-group>
          <div class="btn-group">
            <van-button type="danger" block round :loading="smsLoading" @click="handleSmsLogin">{{ $t('login.submit_login') }}</van-button>
          </div>
        </van-tab>
        <van-tab :title="$t('login.tab_password')">
          <van-cell-group inset style="margin-top: 12px">
            <van-field v-model="mobile" :label="$t('login.phone')" :placeholder="$t('login.phone_placeholder')" />
            <van-field v-model="password" type="password" :label="$t('login.password')" :placeholder="$t('login.password_placeholder')" />
            <van-field v-model="inviteCode" :label="$t('login.invite_code')" :placeholder="$t('login.invite_code_placeholder')" />
          </van-cell-group>
          <div class="btn-group">
            <van-button type="danger" block round @click="handleLogin">{{ $t('login.submit_login') }}</van-button>
            <van-button type="primary" plain block round @click="handleRegister" style="margin-top: 10px">
              {{ $t('login.submit_register') }}
            </van-button>
          </div>
        </van-tab>
      </van-tabs>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import { useUserStore } from '../stores/user'
import api, { userFacingMsg } from '../utils/api'
import { refreshCurrency } from '../utils/currency-store'

const { t } = useI18n()

const router = useRouter()
const userStore = useUserStore()

// 短信登录 / 发码接口的失败是 HTTP 200 +「ERR_XXX」技术码（不经过拦截器）：按码换成界面语言，未收录的走通用提示。
// 此前直接弹 r.msg，输错验证码时屏幕上出现的是「ERR_CODE_WRONG」
const LOGIN_ERR = {
  ERR_CODE_WRONG: 'login.code_wrong',
  ERR_CODE_INVALID: 'login.code_wrong',
  ERR_CODE_EXPIRED: 'login.code_expired',
  ERR_CODE_LOCKED: 'login.code_locked',
  ERR_BAD_MOBILE: 'login.invalid_phone',
  ERR_NOT_REGISTERED: 'login.not_registered',
  ERR_ADULT_REQUIRED: 'login.adult_confirm',
  ERR_SMS_COOLDOWN: 'login.sms_cooldown',
  ERR_SMS_DAILY_LIMIT: 'login.sms_daily_limit',
}
const smsErrMsg = (msg) => {
  const key = LOGIN_ERR[String(msg || '').split(':')[0]]
  return key ? t(key) : userFacingMsg(msg, 'common.operation_fail')
}

const tab = ref(0)
const mobile = ref('')
const password = ref('')
const inviteCode = ref('')

// H05：验证码登录（mock 态服务端回显 code）
const smsMobile = ref('')
const smsCode = ref('')
const smsAdult = ref(true)
const smsLoading = ref(false)
const cooldown = ref(0)

async function sendCode() {
  if (!smsMobile.value) return showToast(t('login.phone_password_required'))
  try {
    const r = await api.post('/login/send_sms', { mobile: smsMobile.value })
    if (r.code === 200) {
      if (r.data && r.data.mock && r.data.mock_code) showToast('MOCK code: ' + r.data.mock_code)
      cooldown.value = 60
      const timer = setInterval(() => { cooldown.value--; if (cooldown.value <= 0) clearInterval(timer) }, 1000)
    } else {
      showToast(smsErrMsg(r.msg))
    }
  } catch (e) { /* interceptor */ }
}

async function handleSmsLogin() {
  if (!smsMobile.value || !smsCode.value) return showToast(t('login.phone_password_required'))
  if (!smsAdult.value) return showToast(t('login.adult_confirm'))
  smsLoading.value = true
  try {
    const r = await api.post('/login/sms_login', { mobile: smsMobile.value, code: smsCode.value, adult_confirmed: smsAdult.value })
    if (r.code === 200) {
      localStorage.setItem('token', r.data.token)
      await refreshCurrency().catch(() => {})
      showToast(t('login.login_success'))
      router.push('/')
    } else {
      showToast(smsErrMsg(r.msg))
    }
  } catch (e) { /* interceptor */ }
  smsLoading.value = false
}

const handleLogin = async () => {
  if (!mobile.value || !password.value) {
    return showToast(t('login.phone_password_required'))
  }
  try {
    await userStore.login(mobile.value, password.value)
    refreshCurrency().catch(() => {})
    showToast(t('login.login_success'))
    router.push('/')
  } catch (e) {
    // HTTP 层错误拦截器已提示过；这里只处理 HTTP 200 + 业务码的失败（store 抛出的错误带数字业务码，文案可能是中文）
    if (typeof e.code === 'number') showToast(userFacingMsg(e.message, 'login.login_failed'))
  }
}

const handleRegister = async () => {
  if (!mobile.value || !password.value) {
    return showToast(t('login.phone_password_required'))
  }
  try {
    await userStore.register(mobile.value, password.value, inviteCode.value || undefined)
    refreshCurrency().catch(() => {})
    showToast(t('login.register_success'))
    router.push('/')
  } catch (e) {
    if (typeof e.code === 'number') showToast(userFacingMsg(e.message, 'login.register_failed'))
  }
}
</script>

<style scoped>
.login { min-height: 100vh; background: var(--bg-subtle); }
.login-form { padding: 20px; }
.btn-group { margin-top: 20px; }
</style>
