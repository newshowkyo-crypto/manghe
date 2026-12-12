<template>
  <div class="login">
    <van-nav-bar :title="$t('login.title')" />
    <div class="login-form">
      <!-- H05：验证码 / 账密 双 tab（账密 tab 字节保留） -->
      <div class="login-brand">{{ $t('app.name') }}</div>
      <van-tabs v-model:active="tab">
        <van-tab :title="$t('login.tab_sms')">
          <van-cell-group>
            <van-field v-model="smsMobile" type="tel" autocomplete="tel" :label="$t('login.phone')" :placeholder="$t('login.phone_placeholder')" />
            <van-field v-model="smsCode" inputmode="numeric" autocomplete="one-time-code" center clearable class="code-field" :label="$t('login.sms_code')" placeholder="123456">
              <template #button>
                <van-button class="code-btn" size="small" type="primary" :disabled="cooldown > 0" @click="sendCode">
                  {{ cooldown > 0 ? cooldown + 's' : $t('login.send_code') }}
                </van-button>
              </template>
            </van-field>
            <van-checkbox v-model="smsAdult" shape="square" style="min-height: 44px; display: flex; align-items: center; padding: 8px 16px">
              <span style="font-size: 14px">{{ $t('login.adult_confirm') }}</span>
            </van-checkbox>
            <div class="legal-links">
              <span class="legal-read">{{ $t('login.legal_read') }}</span>
              <router-link class="legal-link" to="/info/protocol/terms">{{ $t('legal.terms') }}</router-link>
              <router-link class="legal-link" to="/info/protocol/privacy">{{ $t('legal.privacy') }}</router-link>
              <router-link class="legal-link" to="/info/protocol/adult_self_exclusion">{{ $t('legal.adult_self_exclusion') }}</router-link>
            </div>
          </van-cell-group>
          <div class="btn-group">
            <van-button type="primary" block round :loading="smsLoading" :disabled="!smsAdult" @click="handleSmsLogin">{{ $t('login.submit_login') }}</van-button>
          </div>
        </van-tab>
        <van-tab :title="$t('login.tab_password')">
          <van-cell-group>
            <van-field v-model="mobile" type="tel" autocomplete="tel" :label="$t('login.phone')" :placeholder="$t('login.phone_placeholder')" />
            <van-field v-model="password" type="password" autocomplete="current-password" :label="$t('login.password')" :placeholder="$t('login.password_placeholder')" />
          </van-cell-group>
          <div class="btn-group">
            <van-button type="primary" block round @click="handleLogin">{{ $t('login.submit_login') }}</van-button>
          </div>
        </van-tab>
      </van-tabs>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import { useUserStore } from '../stores/user'
import api, { userFacingMsg } from '../utils/api'
import { refreshCurrency } from '../utils/currency-store'

const { t } = useI18n()

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

// 短信登录 / 发码接口的失败是 HTTP 200 +「ERR_XXX」技术码（不经过拦截器）：按码换成界面语言，未收录的走通用提示。
// 此前直接弹 r.msg，输错验证码时屏幕上出现的是「ERR_CODE_WRONG」
const LOGIN_ERR = {
  ERR_CODE_WRONG: 'login.code_wrong',
  ERR_CODE_INVALID: 'login.code_wrong',
  ERR_CODE_EXPIRED: 'login.code_expired',
  ERR_CODE_LOCKED: 'login.code_locked',
  ERR_BAD_MOBILE: 'login.invalid_phone',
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

// H05：验证码登录（mock 态服务端回显 code）
const smsMobile = ref('')
const smsCode = ref('')
const smsAdult = ref(false) // N19/G-50：年龄声明必须主动勾选，默认不勾
const smsLoading = ref(false)
const cooldown = ref(0)

// N19/G-53：投放链接参数自动带入（参数名与 lib/attribution.js 一致）
const routeParam = (...names) => {
  for (const n of names) {
    const v = route.query[n]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return undefined
}

// 登录后回到来时的页面：游客在盒子详情点「开盒」或直达需登录的页面时，登录门会带上 redirect。
// 只认站内路径（以单个 / 开头），其余一律回首页，防止被拿来跳外站
const redirectAfterLogin = () => {
  const r = route.query.redirect
  return typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/'
}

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
    const body = { mobile: smsMobile.value, code: smsCode.value, adult_confirmed: smsAdult.value }
    const invite = routeParam('ref_code', 'ref')
    const clickId = routeParam('click_id', 'clickid')
    if (invite) body.invite_code = invite
    if (clickId) body.click_id = clickId
    const r = await api.post('/login/sms_login', body)
    if (r.code === 200) {
      localStorage.setItem('token', r.data.token)
      await refreshCurrency().catch(() => {})
      showToast(t('login.login_success'))
      router.push(redirectAfterLogin())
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
    router.push(redirectAfterLogin())
  } catch (e) {
    // HTTP 层错误拦截器已提示过；这里只处理 HTTP 200 + 业务码的失败（store 抛出的错误带数字业务码，文案可能是中文）
    if (typeof e.code === 'number') showToast(userFacingMsg(e.message, 'login.login_failed'))
  }
}
</script>

<style scoped>
.login { min-height: 100vh; background: var(--bg-subtle); }
.login-form { padding: 0 20px 24px; }
.login-brand { text-align: center; padding: 32px 0 24px; font-size: 25px; font-weight: 700; letter-spacing: -.04em; }
.login-form :deep(.van-tabs__wrap) { border-radius: 14px 14px 0 0; }
.login-form :deep(.van-cell-group) { padding: 8px 0; border-radius: 0 0 14px 14px; }
.login-form :deep(.van-field) { flex-direction: column; padding: 12px 16px; gap: 6px; }
.login-form :deep(.van-field__label) { width: 100%; font-weight: 600; margin: 0; }
.login-form :deep(.van-field__value) { width: 100%; }
.login-form :deep(.van-field__body) { padding-inline-start: 12px; background: var(--bg-subtle); border: 1px solid var(--border-color-strong); border-radius: 10px; }
.login-form :deep(.van-field__body:focus-within) { outline: 2px solid var(--focus-ring); }
.login-form :deep(.van-field__control) { font-size: 16px; outline: none; }
.login-form :deep(.van-field__button) { padding-inline-start: 4px; }
.code-btn { border-radius: 8px; padding: 0 10px; font-size: 13px; font-weight: 600; }
.btn-group { margin-top: 16px; }
.btn-group .van-button { min-height: 48px; font-size: 16px; font-weight: 700; }
.legal-links { display: flex; flex-wrap: wrap; align-items: center; column-gap: 6px; padding: 0 16px; font-size: 13px; line-height: 1.4; color: var(--text-secondary); }
.legal-link + .legal-link { flex-basis: 100%; }
.legal-link { display: inline-flex; align-items: center; min-height: 44px; color: var(--info); }
@media (max-height: 690px) {
  .login-brand { padding: 16px 0; font-size: 22px; }
}
@media (max-width: 360px) {
  .login-form { padding-inline: 12px; }
  .code-field :deep(.van-field__body) { flex-wrap: wrap; }
  .code-field :deep(.van-field__control) { flex: 1 1 86px; }
  .code-field :deep(.van-field__button) { max-width: 100%; }
}
</style>
