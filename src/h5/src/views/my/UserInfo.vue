<!-- 原版页面路径: /pages/my/userInfo/index -->
<template>
  <div class="user-info">
    <van-nav-bar :title="$t('userInfo.title')" left-arrow @click-left="$router.back()" />

    <div class="info-content">
      <!-- 头像 -->
      <van-cell-group inset>
        <van-cell :title="$t('userInfo.avatar')" center>
          <template #default>
            <div class="avatar-wrap">
              <van-image round width="60" height="60" :src="userInfo.avatar || defaultAvatar" />
              <van-icon name="photograph" size="18" color="var(--c-on-light)" class="camera-icon" />
            </div>
          </template>
        </van-cell>
      </van-cell-group>

      <!-- 基本信息 -->
      <van-cell-group inset style="margin-top: 12px">
        <van-cell
          :title="$t('userInfo.nickname')"
          :value="userInfo.nickname || t('userInfo.not_set')"
          is-link
          @click="showNicknameEdit = true"
        />
        <van-cell
          :title="$t('userInfo.mobile')"
          :value="userInfo.mobile ? maskMobile(userInfo.mobile) : $t('userInfo.not_bound_tap')"
          is-link
          @click="showMobileEdit = true"
        />
      </van-cell-group>

      <!-- 其他信息 -->
      <van-cell-group inset style="margin-top: 12px">
        <van-cell :title="$t('userInfo.uid')" :value="userInfo.uid || '-'" />
        <van-cell :title="$t('userInfo.invite_code')" :value="userInfo.invite_code || '-'" />
        <van-cell :title="$t('userInfo.register_time')" :value="formatTime(userInfo.create_time)" />
      </van-cell-group>

      <!-- 修改资料按钮 -->
      <div class="action-btn" v-if="buttons.length">
        <van-button
          v-for="btn in buttons"
          :key="btn.id"
          type="primary"
          plain
          round
          block
          style="margin-bottom: 8px"
          @click="handleButtonAction(btn)"
        >
          {{ btn.title }}
        </van-button>
      </div>
    </div>

    <!-- 昵称编辑 -->
    <van-popup v-model:show="showNicknameEdit" round position="bottom" :style="{ height: '50%' }">
      <div class="popup-content">
        <div class="popup-title">{{ $t('userInfo.input_nickname_placeholder') }}</div>
        <van-field
          v-model="nicknameInput"
          :placeholder="$t('userInfo.input_nickname_placeholder')"
          maxlength="20"
          show-word-limit
        />
        <van-button type="primary" round block @click="saveNickname">
          {{ $t('common.save') }}
        </van-button>
      </div>
    </van-popup>

    <!-- 手机号编辑 -->
    <van-popup v-model:show="showMobileEdit" round position="bottom" :style="{ height: '50%' }">
      <div class="popup-content">
        <div class="popup-title">{{ $t('userInfo.modify_mobile_title') }}</div>
        <van-field
          v-model="mobileInput"
          :placeholder="$t('userInfo.input_mobile_placeholder')"
          type="tel"
          maxlength="11"
        />
        <van-field
          v-model="codeInput"
          :placeholder="$t('userInfo.input_code_placeholder')"
          center
          maxlength="6"
        >
          <template #button>
            <van-button size="small" type="primary" :disabled="countdown > 0" @click="sendCode">
              {{ countdown > 0 ? `${countdown}s` : $t('userInfo.get_code') }}
            </van-button>
          </template>
        </van-field>
        <van-button type="primary" round block @click="saveMobile">
          {{ $t('userInfo.confirm_bind') }}
        </van-button>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const userInfo = ref({})
const buttons = ref([])
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23eee" width="60" height="60"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EU%3C/text%3E%3C/svg%3E'

const showNicknameEdit = ref(false)
const showMobileEdit = ref(false)
const nicknameInput = ref('')
const mobileInput = ref('')
const codeInput = ref('')
const countdown = ref(0)

const maskMobile = (mobile) => {
  if (!mobile || mobile.length < 7) return mobile
  return mobile.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const handleButtonAction = (btn) => {
  if (btn.action_type === 'handler' && btn.action_value) {
    // 处理按钮动作
    showToast(t('userInfo.action_triggered', { value: btn.action_value }))
  }
}

const saveNickname = async () => {
  try {
    await originalApi.post('/member/change_info', { nickname: nicknameInput.value })
    userInfo.value.nickname = nicknameInput.value
    showNicknameEdit.value = false
    showToast(t('userInfo.save_success'))
  } catch (e) {
    // handled by interceptor
  }
}

const sendCode = async () => {
  if (!mobileInput.value || mobileInput.value.length !== 11) {
    showToast(t('userInfo.phone_invalid'))
    return
  }
  try {
    await originalApi.post('/login/send_sms', { mobile: mobileInput.value })
    showToast(t('userInfo.code_sent'))
    countdown.value = 60
    const timer = setInterval(() => {
      countdown.value--
      if (countdown.value <= 0) clearInterval(timer)
    }, 1000)
  } catch (e) {
    // handled by interceptor
  }
}

const saveMobile = async () => {
  if (!codeInput.value) {
    showToast(t('userInfo.code_required'))
    return
  }
  try {
    await originalApi.post('/member/bind_mobile', {
      mobile: mobileInput.value,
      code: codeInput.value
    })
    userInfo.value.mobile = mobileInput.value
    showMobileEdit.value = false
    showToast(t('userInfo.bind_success'))
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  try {
    const [infoRes, btnRes] = await Promise.all([
      originalApi.get('/member/get_user_info'),
      originalApi.get('/common/get_front_buttons', { params: { scene: 'user_info_action' } })
    ])
    userInfo.value = infoRes?.data || {}
    buttons.value = btnRes?.data?.user_info_action || []
    nicknameInput.value = userInfo.value.nickname || ''
  } catch (e) {
    // handled by interceptor
  }
}

onMounted(loadData)
</script>

<style scoped>
.user-info {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.info-content { padding-top: 12px; }

.avatar-wrap {
  position: relative;
  display: inline-block;
}
.camera-icon {
  position: absolute;
  bottom: 0;
  right: 0;
  background: var(--brand-primary);
  border-radius: 50%;
  padding: 4px;
}

.action-btn {
  padding: 16px;
}

.popup-content {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.popup-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
</style>
