<template>
  <div class="vip-page">
    <van-nav-bar :title="$t('Vip.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <div v-else class="vip-content">
      <!-- 当前等级卡片 -->
      <div class="level-card">
        <div class="level-header">
          <div class="level-icon">
            <van-icon name="vip-card-o" size="32" color="var(--c-on-light)" />
          </div>
          <div class="level-info">
            <div class="level-name">{{ currentLevel.name || $t('Vip.default_level') }}</div>
            <div class="level-desc">{{ currentLevel.desc || $t('Vip.level_desc_default') }}</div>
          </div>
          <div class="level-badge">{{ currentLevel.level || 0 }}</div>
        </div>
        <div class="level-progress" v-if="nextLevel">
          <div class="progress-info">
            <span>{{ $t('Vip.next_level') }}: {{ nextLevel.name }}</span>
            <span>{{ currentConsumption }} / {{ nextLevel.threshold }}</span>
          </div>
          <van-progress
            :percentage="progressPercentage"
            color="linear-gradient(90deg, #FFD700, #FFA500)"
            :show-pivot="false"
            stroke-width="8"
          />
        </div>
      </div>

      <!-- 等级列表 -->
      <div class="level-list">
        <div class="list-title">{{ $t('Vip.level_list_title') }}</div>
        <div
          class="level-item"
          :class="{ 'active': level.level === currentLevel.level }"
          v-for="level in levelList"
          :key="level.level"
        >
          <div class="item-left">
            <div class="item-icon">
              <van-icon name="medal-o" size="20" :color="level.level === currentLevel.level ? 'var(--c-on-light)' : 'var(--brand-primary-text)'" />
            </div>
            <div class="item-info">
              <div class="item-name">{{ level.name }}</div>
              <div class="item-desc">{{ level.desc || $t('Vip.level_desc_default') }}</div>
            </div>
          </div>
          <div class="item-right">
            <div class="item-threshold">{{ $t('Vip.threshold_text') }}{{ level.threshold }}</div>
            <van-tag v-if="level.level === currentLevel.level" type="success" size="small">
              {{ $t('Vip.current_level_tag') }}
            </van-tag>
          </div>
        </div>
      </div>

      <!-- 权益说明 -->
      <div class="benefits-card" v-if="currentLevel.benefits">
        <div class="benefits-title">{{ $t('Vip.benefits_title') }}</div>
        <div class="benefits-list">
          <div class="benefit-item" v-for="(benefit, idx) in currentLevel.benefits" :key="idx">
            <van-icon name="checked" size="14" color="var(--success)" />
            <span>{{ benefit }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../utils/api'

const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const levelList = ref([])
const currentLevel = ref({})
const currentConsumption = ref(0)

const nextLevel = computed(() => {
  const current = currentLevel.value.level || 0
  return levelList.value.find(l => l.level === current + 1) || null
})

const progressPercentage = computed(() => {
  if (!nextLevel.value) return 100
  const threshold = nextLevel.value.threshold || 1
  return Math.min(Math.round((currentConsumption.value / threshold) * 100), 100)
})

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_member_level + /api/common/get_member_consumption_level
    const [levelRes, consumptionRes] = await Promise.allSettled([
      api.get('/common/get_member_level'),
      api.get('/common/get_member_consumption_level')
    ])

    if (levelRes.status === 'fulfilled') {
      const data = levelRes.value.data || {}
      levelList.value = data.list || data.levels || data || []
      currentLevel.value = data.current || data.user_level || levelList.value[0] || {}
    }

    if (consumptionRes.status === 'fulfilled') {
      const data = consumptionRes.value.data || {}
      currentConsumption.value = data.consumption || data.total || data.amount || 0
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
.vip-page {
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
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 60%; }

.level-card {
  margin: 12px;
  padding: 20px;
  background: linear-gradient(135deg, #1a1a2e, #16213e);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  color: #fff;
}

.level-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.level-icon {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #FFD700, #FFA500);
  border-radius: 50%;
}

.level-info {
  flex: 1;
}

.level-name {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin-bottom: 4px;
}

.level-desc {
  font-size: var(--fs-xs);
  opacity: 0.8;
}

.level-badge {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: #FFD700;
}

.level-progress {
  margin-top: 8px;
}

.progress-info {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-xs);
  opacity: 0.9;
  margin-bottom: 8px;
}

.level-list {
  margin: 12px;
}

.list-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}

.level-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.level-item.active {
  background: var(--brand-primary);
  color: var(--c-on-light);
}

.level-item.active .item-desc,
.level-item.active .item-threshold {
  color: var(--c-on-light);
}

.item-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.item-icon {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--brand-primary-light);
  border-radius: 50%;
}

.level-item.active .item-icon {
  background: rgba(255, 255, 255, 0.2);
}

.item-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  margin-bottom: 2px;
}

.item-desc {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.item-right {
  text-align: right;
}

.item-threshold {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-bottom: 4px;
}

.benefits-card {
  margin: 12px;
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.benefits-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}

.benefits-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.benefit-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-sm);
  color: var(--text-regular);
}
</style>
