<template>
  <div class="pt-index">
    <van-nav-bar :title="$t('ptIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 玩家进度 -->
    <div class="player-progress">
      <div class="progress-item">
        <div class="progress-label">{{ $t('ptIndex.current_level') }}</div>
        <div class="progress-value">{{ playerInfo.current_level ?? 0 }}</div>
      </div>
      <div class="progress-divider"></div>
      <div class="progress-item">
        <div class="progress-label">{{ $t('ptIndex.best_level') }}</div>
        <div class="progress-value best">{{ playerInfo.best_level ?? 0 }}</div>
      </div>
      <div class="progress-divider"></div>
      <div class="progress-item">
        <div class="progress-label">{{ $t('ptIndex.challenge_count') }}</div>
        <div class="progress-value">{{ playerInfo.challenge_count ?? 0 }}</div>
      </div>
    </div>

    <!-- 塔形视觉 -->
    <div class="tower-wrap" v-if="!loading">
      <div class="tower-visual">
        <!-- 自下而上渲染塔层 -->
        <div
          v-for="(level, idx) in reversedTower"
          :key="level.level"
          class="tower-level"
          :class="{
            'is-current': level.level === playerInfo.current_level,
            'is-passed': level.level < playerInfo.current_level,
            'is-locked': level.level > playerInfo.current_level
          }"
        >
          <div class="level-badge">{{ level.level }}</div>
          <div class="level-info">
            <div class="level-name">{{ level.name || $t('ptIndex.level_template', { level: level.level }) }}</div>
            <div class="level-rate">{{ $t('ptIndex.pass_rate_template', { rate: level.pass_rate ?? '--' }) }}</div>
            <div class="level-pool">{{ $t('ptIndex.prize_count_template', { count: level.prize_pool_count ?? 0 }) }}</div>
          </div>
          <div class="level-status">
            <van-icon v-if="level.level < playerInfo.current_level" name="checked" color="var(--success)" size="18" />
            <van-icon v-else-if="level.level === playerInfo.current_level" name="arrow" color="var(--brand-primary-text)" size="18" />
            <van-icon v-else name="lock" color="var(--text-secondary)" size="18" />
          </div>
        </div>
      </div>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 5" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('ptIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ptIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!towerLevels.length" :description="$t('ptIndex.empty')" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import api from '../../utils/api'

const towerLevels = ref([])
const playerInfo = ref({
  current_level: 0,
  best_level: 0,
  challenge_count: 0
})
const loading = ref(true)
const error = ref(false)

const reversedTower = computed(() => {
  // 自下而上：最高层在最上面
  return [...towerLevels.value].reverse()
})

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_blind_box_of_tower_max 和 /api/common/pata_config
    const [boxRes, configRes] = await Promise.allSettled([
      api.get('/common/get_blind_box_of_tower_max'),
      api.get('/common/pata_config')
    ])

    if (boxRes.status === 'fulfilled') {
      towerLevels.value = boxRes.value.data?.list || boxRes.value.data?.levels || boxRes.value.data || []
    }
    if (configRes.status === 'fulfilled') {
      playerInfo.value = configRes.value.data?.player_info || playerInfo.value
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
.pt-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.player-progress {
  display: flex;
  align-items: center;
  justify-content: space-around;
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.progress-item { text-align: center; flex: 1; }
.progress-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-bottom: 4px;
}
.progress-value {
  font-size: var(--fs-3xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.progress-value.best {
  color: var(--brand-primary-text);
}
.progress-divider {
  width: 1px;
  height: 32px;
  background: var(--divider);
}

.tower-wrap {
  margin: 0 12px;
  padding: 16px 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.tower-visual {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tower-level {
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  border: 2px solid transparent;
  transition: all 0.2s;
}
.tower-level.is-current {
  border-color: var(--brand-primary);
  background: var(--brand-primary-light);
}
/* 已通过 / 未解锁层不再整行降 opacity（会把文字对比度拉低），改用次要文字色表达层级 */
.tower-level.is-passed .level-name,
.tower-level.is-locked .level-name {
  color: var(--text-secondary);
}
.level-badge {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--brand-primary);
  color: var(--c-on-light);
  font-weight: var(--fw-bold);
  font-size: var(--fs-md);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
  flex-shrink: 0;
}
.is-passed .level-badge { background: var(--c-solid-success); color: #fff; }
.is-locked .level-badge { background: var(--text-disabled); color: var(--text-primary); }
.level-info { flex: 1; min-width: 0; }
.level-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 2px;
}
.level-rate {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
  margin-bottom: 2px;
}
.level-pool {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.level-status { flex-shrink: 0; }

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
</style>
