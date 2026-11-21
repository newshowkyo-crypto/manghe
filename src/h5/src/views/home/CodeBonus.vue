<!-- 原版页面路径: /pages/home/codeBonus/index -->
<template>
  <div class="code-bonus">
    <van-nav-bar :title="$t('codeBonus.title')" left-arrow @click-left="$router.back()" />

    <!-- 未登录提示 -->
    <div v-if="!isLoggedIn" class="login-tip">
      <van-icon name="warning-o" size="48" color="var(--brand-primary)" />
      <p>{{ $t('common.login_required') }}</p>
      <van-button type="primary" round block @click="$router.push('/login')">
        {{ $t('nav.login') }}
      </van-button>
    </div>

    <template v-else>
      <!-- 口令输入区 -->
      <div class="bonus-card">
        <div class="bonus-bg">
          <img src="https://image.99blog.cn/v6max/hbBg.png" alt="" class="bg-img" />
        </div>
        <div class="input-box">
          <van-field
            v-model="code"
            :placeholder="$t('codeBonus.code_placeholder')"
            clearable
            class="code-input"
          >
            <template #button>
              <van-button size="small" type="primary" @click="handleClaim">
                {{ $t('codeBonus.claim') }}
              </van-button>
            </template>
          </van-field>
        </div>
      </div>

      <!-- 操作按钮 -->
      <div class="action-bar">
        <van-button
          class="action-btn"
          type="primary"
          round
          block
          :loading="loading"
          @click="handleShare"
        >
          {{ $t('codeBonus.share_code') }}
        </van-button>
      </div>

      <!-- 领取记录 -->
      <div class="log-section" v-if="logList.length">
        <div class="log-header">
          <span class="log-title">{{ $t('codeBonus.log_title') }}</span>
          <span class="log-count">
            {{ $t('codeBonus.log_count_template', { count: logList.length }) }}
          </span>
        </div>
        <div class="log-list">
          <div class="log-item" v-for="item in logList" :key="item.id">
            <van-image round width="36" height="36" :src="item.avatar || defaultAvatar" />
            <div class="log-info">
              <div class="log-name">{{ item.nickname || item.mobile }}</div>
              <div class="log-time">{{ formatTime(item.create_time) }}</div>
            </div>
            <div class="log-amount">+{{ item.amount }}</div>
          </div>
        </div>
        <div class="load-more" v-if="hasMore" @click="loadMore">
          {{ $t('codeBonus.load_more') }}
        </div>
      </div>

      <van-empty v-else :description="$t('common.no_data')" />
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const isLoggedIn = !!localStorage.getItem('token')
const code = ref('')
const loading = ref(false)
const logList = ref([])
const hasMore = ref(false)
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23eee" width="60" height="60"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EU%3C/text%3E%3C/svg%3E'

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const handleClaim = async () => {
  if (!code.value) {
    showToast(t('codeBonus.code_required'))
    return
  }
  loading.value = true
  try {
    const res = await originalApi.get('/common/get_front_buttons', {
      params: { scene: 'code_bonus_action' }
    })
    showToast(t('codeBonus.claim_success'))
    await loadLogs()
  } catch (e) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}

const handleShare = () => {
  showDialog({
    title: t('codeBonus.login_required_title'),
    message: t('codeBonus.login_required_message'),
    confirmButtonText: t('codeBonus.confirm_button')
  })
}

const loadLogs = async () => {
  try {
    const res = await originalApi.get('/common/get_front_buttons', {
      params: { scene: 'code_bonus_action' }
    })
    logList.value = res?.data?.list || []
    hasMore.value = false
  } catch (e) {
    // handled by interceptor
  }
}

const loadMore = () => {
  // 加载更多逻辑
}

onMounted(() => {
  if (isLoggedIn) loadLogs()
})
</script>

<style scoped>
.code-bonus {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.login-tip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 40px;
  gap: 16px;
}
.login-tip p {
  font-size: var(--fs-md);
  color: var(--text-secondary);
}

.bonus-card {
  position: relative;
  margin: 12px;
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.bonus-bg {
  position: absolute;
  inset: 0;
}
.bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.input-box {
  position: relative;
  padding: 120px 20px 40px;
  background: rgba(255, 255, 255, 0.85);
  margin: 0 16px;
  border-radius: var(--radius-lg);
}
.code-input {
  background: rgba(255, 255, 255, 0.6);
  border-radius: var(--radius-full);
  padding: 4px;
}

.action-bar {
  padding: 0 20px;
  margin-top: 16px;
}
.action-btn {
  background: var(--brand-gradient);
  border: none;
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}

.log-section {
  margin: 20px 12px 0;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  padding: 16px;
}
.log-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.log-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.log-count {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.log-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.log-item:last-child { border-bottom: none; }
.log-info { flex: 1; min-width: 0; }
.log-name {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  font-weight: var(--fw-medium);
}
.log-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 2px;
}
.log-amount {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--brand-primary);
}
.load-more {
  text-align: center;
  padding: 12px;
  font-size: var(--fs-sm);
  color: var(--brand-primary);
}
</style>
