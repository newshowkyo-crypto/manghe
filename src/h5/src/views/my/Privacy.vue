<!-- 原版页面路径: /pages/my/privacy/index -->
<template>
  <div class="privacy-page">
    <van-nav-bar :title="$t('privacy.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
      <div class="skeleton-card">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <div v-else class="privacy-content">
      <!-- 隐私偏好 -->
      <div class="section-card">
        <div class="section-title">{{ $t('privacy.preferences_title') }}</div>
        <van-cell-group>
          <van-cell
            :title="$t('privacy.pref_email')"
            :label="$t('privacy.pref_email_desc')"
            @click="prefs.email = !prefs.email"
          >
            <template #right-icon>
              <van-switch v-model="prefs.email" size="20" />
            </template>
          </van-cell>
          <van-cell
            :title="$t('privacy.pref_sms')"
            :label="$t('privacy.pref_sms_desc')"
            @click="prefs.sms = !prefs.sms"
          >
            <template #right-icon>
              <van-switch v-model="prefs.sms" size="20" />
            </template>
          </van-cell>
          <van-cell
            :title="$t('privacy.pref_personalized')"
            :label="$t('privacy.pref_personalized_desc')"
            @click="prefs.personalized = !prefs.personalized"
          >
            <template #right-icon>
              <van-switch v-model="prefs.personalized" size="20" />
            </template>
          </van-cell>
          <van-cell
            :title="$t('privacy.pref_analytics')"
            :label="$t('privacy.pref_analytics_desc')"
            @click="prefs.analytics = !prefs.analytics"
          >
            <template #right-icon>
              <van-switch v-model="prefs.analytics" size="20" />
            </template>
          </van-cell>
        </van-cell-group>
        <van-button type="primary" round block @click="savePrefs">
          {{ $t('privacy.save_preferences') }}
        </van-button>
      </div>

      <!-- 我的数据 -->
      <div class="section-card">
        <div class="section-title">{{ $t('privacy.data_title') }}</div>
        <div class="data-grid">
          <div class="data-item">
            <div class="data-value">{{ dataSummary.paid_orders }}</div>
            <div class="data-label">{{ $t('privacy.summary_paid_orders') }}</div>
          </div>
          <div class="data-item">
            <div class="data-value">{{ dataSummary.warehouse }}</div>
            <div class="data-label">{{ $t('privacy.summary_warehouse') }}</div>
          </div>
          <div class="data-item">
            <div class="data-value">{{ dataSummary.complaints }}</div>
            <div class="data-label">{{ $t('privacy.summary_complaints') }}</div>
          </div>
        </div>
        <van-button plain type="primary" round block @click="requestExport">
          {{ $t('privacy.request_export') }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const prefs = ref({
  email: true,
  sms: true,
  personalized: true,
  analytics: false
})
const dataSummary = ref({
  paid_orders: 0,
  warehouse: 0,
  complaints: 0
})

const savePrefs = async () => {
  try {
    await originalApi.post('/member/privacy_center', { prefs: prefs.value })
    showToast(t('userInfo.save_success'))
  } catch (e) {
    // handled by interceptor
  }
}

const requestExport = () => {
  showDialog({
    title: t('userInfo.account_data_export_title'),
    message: t('userInfo.account_data_export_message'),
    confirmButtonText: t('userInfo.confirm_button'),
    cancelButtonText: t('userInfo.cancel_button')
  }).then(() => {
    showToast(t('userInfo.export_generated'))
  })
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/member/privacy_center')
    if (res?.data?.prefs) {
      prefs.value = { ...prefs.value, ...res.data.prefs }
    }
    if (res?.data?.summary) {
      dataSummary.value = { ...dataSummary.value, ...res.data.summary }
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.privacy-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.privacy-content { padding: 12px; }
.section-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.section-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.section-card .van-button {
  margin-top: 12px;
}

.data-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin-bottom: 12px;
}
.data-item {
  min-width: 0;
  overflow-wrap: anywhere;
  text-align: center;
  padding: 12px;
  background: var(--bg-muted);
  border-radius: var(--radius-md);
}
.data-value {
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.data-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}
</style>
