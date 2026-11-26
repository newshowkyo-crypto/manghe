<!-- 原版页面路径: /pages/my/login -->
<template>
  <div class="my-login">
    <van-nav-bar :title="$t('login.title')" />

    <div class="login-form">
      <van-cell-group inset>
        <van-field
          v-model="mobile"
          :label="$t('login.phone')"
          :placeholder="$t('login.phone_placeholder')"
        />
        <van-field
          v-model="password"
          type="password"
          :label="$t('login.password')"
          :placeholder="$t('login.password_placeholder')"
        />
        <van-field
          v-model="inviteCode"
          :label="$t('login.invite_code')"
          :placeholder="$t('login.invite_code_placeholder')"
        />
      </van-cell-group>

      <div class="btn-group">
        <van-button type="danger" block round @click="handleLogin">
          {{ $t('login.submit_login') }}
        </van-button>
        <van-button type="primary" plain block round @click="handleRegister" style="margin-top: 10px">
          {{ $t('login.submit_register') }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import { useUserStore } from '../../stores/user'

const { t } = useI18n()

const router = useRouter()
const userStore = useUserStore()

const mobile = ref('')
const password = ref('')
const inviteCode = ref('')

const handleLogin = async () => {
  if (!mobile.value || !password.value) {
    return showToast(t('login.phone_password_required'))
  }
  try {
    await userStore.login(mobile.value, password.value)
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
    showToast(t('login.register_success'))
    router.push('/')
  } catch (e) {
    // toast handled by interceptor
  }
}
</script>

<style scoped>
.my-login { min-height: 100vh; background: var(--bg-subtle); }
.login-form { padding: 20px; }
.btn-group { margin-top: 20px; }
</style>
