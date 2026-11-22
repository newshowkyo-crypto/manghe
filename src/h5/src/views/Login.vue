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
        <van-tab :title="$t('login.tab_wechat')">
          <div class="wechat-soon">Pronto disponible</div>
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
import api from '../utils/api'
import { refreshCurrency } from '../utils/currency-store'

const { t } = useI18n()

const router = useRouter()
const userStore = useUserStore()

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
      showToast(r.msg)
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
      showToast(r.msg)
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
    // toast handled by interceptor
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
    // toast handled by interceptor
  }
}
</script>

<style scoped>
.login { min-height: 100vh; background: #f7f8fa; }
.login-form { padding: 20px; }
.btn-group { margin-top: 20px; }
.wechat-soon { text-align: center; color: #999; padding: 40px 0; font-size: 14px; }
</style>
