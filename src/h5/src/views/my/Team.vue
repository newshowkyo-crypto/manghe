<!-- 原版页面路径: /pages/my/team/index -->
<template>
  <div class="team-page">
    <van-nav-bar :title="$t('my.team')" left-arrow @click-left="$router.back()" />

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

    <template v-else>
      <!-- 团队统计 -->
      <div class="team-header">
        <div class="stat-item">
          <div class="stat-value">{{ teamInfo.total_members || 0 }}</div>
          <div class="stat-label">{{ $t('team.members_label') }}</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">{{ teamInfo.total_consumption || 0 }}</div>
          <div class="stat-label">{{ $t('team.consumption_col') }}</div>
        </div>
        <div class="stat-item">
          <div class="stat-value text-brand">{{ teamInfo.total_income || 0 }}</div>
          <div class="stat-label">{{ $t('team.income_col') }}</div>
        </div>
      </div>

      <!-- 邀请码 -->
      <div class="invite-code-card">
        <div class="code-label">{{ $t('team.invite_code_label') }}</div>
        <div class="code-value">{{ teamInfo.invite_code || '-' }}</div>
        <van-button size="small" type="primary" round @click="copyCode">
          {{ $t('common.copy') }}
        </van-button>
      </div>

      <!-- 成员列表 -->
      <div class="member-section">
        <div class="section-title">{{ $t('team.detail_title') }}</div>
        <div v-if="!memberList.length" class="empty-wrap">
          <van-empty :description="$t('team.empty')" />
        </div>
        <div v-else class="member-list">
          <div class="member-item" v-for="item in memberList" :key="item.id">
            <van-image round width="44" height="44" :src="item.avatar || defaultAvatar" />
            <div class="member-info">
              <div class="member-name">{{ item.nickname || item.mobile }}</div>
              <div class="member-stats">
                <span>{{ $t('team.consumption') }} {{ $formatCurrency(item.consumption || 0, { divideBy100: false }) }}</span>
                <span class="income">{{ $t('team.income') }} {{ $formatCurrency(item.income || 0, { divideBy100: false }) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const teamInfo = ref({})
const memberList = ref([])
const defaultAvatar = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="60" height="60"%3E%3Crect fill="%23eee" width="60" height="60"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EU%3C/text%3E%3C/svg%3E'

const copyCode = () => {
  const code = teamInfo.value.invite_code
  if (!code) return
  navigator.clipboard.writeText(code).then(() => {
    showToast(t('common.copy_success'))
  }).catch(() => {
    showToast(t('team.copy_fail'))
  })
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/member/get_my_team', { params: { type: 1 } })
    teamInfo.value = res?.data?.info || {}
    memberList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.team-page {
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

.team-header {
  display: flex;
  justify-content: space-around;
  margin: 12px;
  padding: 20px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.stat-item { text-align: center; }
.stat-value {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.stat-value.text-brand {
  color: var(--brand-primary-text);
}
.stat-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}

.invite-code-card {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.code-label {
  font-size: var(--fs-sm);
  color: var(--text-placeholder);
}
.code-value {
  flex: 1;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.member-section {
  margin: 0 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  padding: 16px;
}
.section-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.member-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--divider);
}
.member-item:last-child { border-bottom: none; }
.member-info { flex: 1; min-width: 0; }
.member-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.member-stats {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  display: flex;
  gap: 12px;
}
.member-stats .income {
  color: var(--brand-primary-text);
}
</style>
