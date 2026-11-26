<template>
  <div class="signin-page">
    <van-nav-bar :title="$t('SignIn.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card skeleton"></div>
      <div class="skeleton-line skeleton"></div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <div v-else class="signin-content">
      <!-- 签到状态卡片 -->
      <div class="status-card">
        <div class="status-header">
          <div class="status-title">{{ $t('SignIn.status_title') }}</div>
          <div class="status-desc" :class="{ 'signed': todaySigned }">
            {{ todaySigned ? $t('SignIn.today_signed') : $t('SignIn.today_unsigned') }}
          </div>
        </div>
        <van-button
          type="primary"
          block
          round
          :disabled="todaySigned || signing"
          :loading="signing"
          @click="handleSign"
        >
          {{ todaySigned ? $t('SignIn.signed_btn') : $t('SignIn.sign_btn') }}
        </van-button>
      </div>

      <!-- 签到日历 -->
      <div class="calendar-card">
        <div class="calendar-title">{{ $t('SignIn.calendar_title') }}</div>
        <div class="calendar-grid">
          <div
            class="calendar-item"
            :class="{ 'signed': day.signed, 'today': day.isToday }"
            v-for="day in calendarDays"
            :key="day.day"
          >
            <div class="day-number">{{ day.day }}</div>
            <div class="day-status">
              <van-icon v-if="day.signed" name="checked" size="14" color="var(--success)" />
              <span v-else class="day-reward">+{{ day.reward }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 签到记录 -->
      <div class="record-card" v-if="signRecords.length">
        <div class="record-title">{{ $t('SignIn.record_title') }}</div>
        <div class="record-list">
          <div class="record-item" v-for="record in signRecords" :key="record.id || record.sign_date">
            <div class="record-info">
              <div class="record-date">{{ record.sign_date }}</div>
              <div class="record-reward">{{ $t('SignIn.reward_text') }}{{ record.reward }}</div>
            </div>
            <van-tag type="success" size="small">{{ $t('SignIn.record_signed') }}</van-tag>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast, showLoadingToast, closeToast } from 'vant'
import api from '../utils/api'

const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const signing = ref(false)
const settings = ref([])
const signLogs = ref([])
const todaySigned = ref(false)

const calendarDays = computed(() => {
  const days = []
  const totalDays = settings.value.length || 7
  for (let i = 1; i <= totalDays; i++) {
    const setting = settings.value.find(s => s.day === i)
    days.push({
      day: i,
      reward: setting?.reward || 0,
      signed: signLogs.value.some(log => log.day === i),
      isToday: i === (signLogs.value.length + (todaySigned.value ? 0 : 1))
    })
  }
  return days
})

const signRecords = computed(() => {
  return signLogs.value.map(log => ({
    id: log.id,
    sign_date: log.sign_date,
    reward: log.reward
  }))
})

const handleSign = async () => {
  if (todaySigned.value) return
  showLoadingToast({ message: t('SignIn.signing'), forbidClick: true, duration: 0 })
  signing.value = true
  try {
    // 原版契约：/api/member/qiandao
    const res = await api.post('/member/qiandao')
    if (res.code === 200 || res.code === 1) {
      todaySigned.value = true
      showToast(t('SignIn.sign_success'))
      await loadData()
    } else {
      showToast(res.msg || t('SignIn.sign_fail'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    signing.value = false
    closeToast()
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/member/get_qiandao_set_list
    const res = await api.get('/member/get_qiandao_set_list')
    const data = res.data || {}
    settings.value = data.list || data.settings || data || []
    signLogs.value = data.logs || data.records || data.sign_logs || []
    todaySigned.value = data.today_signed ?? data.signed ?? false
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.signin-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  height: 120px;
  margin-bottom: 12px;
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 16px;
  border-radius: var(--radius-xs);
}

.status-card {
  margin: 12px;
  padding: 20px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
  color: var(--c-on-light);
  text-align: center;
}

.status-header {
  margin-bottom: 16px;
}

.status-title {
  font-size: var(--fs-sm);
  margin-bottom: 4px;
}

.status-desc {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
}

.status-desc.signed {
  color: var(--c-on-light);
}

.calendar-card {
  margin: 12px;
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.calendar-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}

.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 8px;
}

.calendar-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 4px;
  background: var(--bg-page);
  border-radius: var(--radius-md);
}

.calendar-item.signed {
  background: var(--brand-primary-light);
}

.calendar-item.today {
  border: 1px solid var(--brand-primary-text);
}

.day-number {
  font-size: var(--fs-sm);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.day-status {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  min-height: 18px;
}

.day-reward {
  color: var(--brand-primary-text);
}

.record-card {
  margin: 12px;
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.record-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}

.record-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.record-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  background: var(--bg-page);
  border-radius: var(--radius-md);
}

.record-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.record-date {
  font-size: var(--fs-sm);
  color: var(--text-primary);
}

.record-reward {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
}
</style>
