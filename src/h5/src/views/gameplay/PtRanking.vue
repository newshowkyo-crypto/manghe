<template>
  <div class="pt-ranking">
    <van-nav-bar :title="$t('ptRanking.title')" left-arrow @click-left="$router.back()" />

    <!-- 我的排名 -->
    <div class="my-rank" v-if="myRank">
      <div class="my-rank-left">
        <div class="rank-num" :class="getRankClass(myRank.rank)">{{ myRank.rank }}</div>
        <div class="my-info">
          <div class="my-name ellipsis">{{ myRank.nickname || $t('ptRanking.me') }}</div>
          <div class="my-level">{{ $t('ptRanking.level_reached', { level: myRank.level ?? 0 }) }}</div>
        </div>
      </div>
      <div class="my-rank-time">{{ formatTime(myRank.updated_at) }}</div>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-list">
      <div class="skeleton-row" v-for="i in 8" :key="i">
        <div class="skeleton-rank skeleton"></div>
        <div class="skeleton-text">
          <div class="skeleton-line skeleton"></div>
          <div class="skeleton-line short skeleton"></div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('ptRanking.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ptRanking.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!rankList.length" :description="$t('ptRanking.empty')" />

    <!-- 排行榜 -->
    <div v-else class="rank-list">
      <div
        class="rank-item"
        :class="getRankClass(item.rank)"
        v-for="item in rankList"
        :key="item.rank"
      >
        <div class="rank-num">
          <template v-if="item.rank <= 3">
            <van-icon :name="rankIcon(item.rank)" :color="rankColor(item.rank)" size="24" />
          </template>
          <template v-else>{{ item.rank }}</template>
        </div>
        <div class="rank-info">
          <div class="rank-name ellipsis">{{ item.nickname || $t('ptRanking.anonymous') }}</div>
          <div class="rank-level">{{ $t('ptRanking.level_reached', { level: item.level ?? 0 }) }}</div>
        </div>
        <div class="rank-time">{{ formatTime(item.updated_at) }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const rankList = ref([])
const myRank = ref(null)
const loading = ref(true)
const error = ref(false)

const rankIcon = (rank) => {
  const map = { 1: 'medal-o', 2: 'medal-o', 3: 'medal-o' }
  return map[rank] || 'medal-o'
}

const rankColor = (rank) => {
  const map = { 1: '#FFD700', 2: '#C0C0C0', 3: '#CD7F32' }
  return map[rank] || 'var(--text-placeholder)'
}

const getRankClass = (rank) => {
  return rank <= 3 ? `top-${rank}` : ''
}

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/ranking/tower')
    rankList.value = res.data?.list || res.data?.ranks || res.data || []
    myRank.value = res.data?.my_rank || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.pt-ranking {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.my-rank {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px;
  padding: 14px 16px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
  color: var(--c-on-light);
}
.my-rank-left {
  display: flex;
  align-items: center;
  gap: 12px;
}
.my-rank .rank-num {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
.my-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.my-level {
  font-size: var(--fs-xs);
  color: var(--c-on-light);
  margin-top: 2px;
}
.my-rank-time {
  font-size: var(--fs-xs);
  color: var(--c-on-light);
}

.skeleton-list { padding: 12px; }
.skeleton-row {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-rank {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  margin-right: 12px;
  flex-shrink: 0;
}
.skeleton-text { flex: 1; }
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.rank-list { padding: 12px; }
.rank-item {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  border-left: 3px solid transparent;
}
.rank-item.top-1 { border-left-color: #FFD700; background: linear-gradient(90deg, rgba(255, 215, 0, 0.08), var(--bg-card-solid)); }
.rank-item.top-2 { border-left-color: #C0C0C0; background: linear-gradient(90deg, rgba(192, 192, 192, 0.08), var(--bg-card-solid)); }
.rank-item.top-3 { border-left-color: #CD7F32; background: linear-gradient(90deg, rgba(205, 127, 50, 0.08), var(--bg-card-solid)); }
.rank-num {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--bg-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-secondary);
  margin-right: 12px;
  flex-shrink: 0;
}
.rank-info { flex: 1; min-width: 0; }
.rank-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.rank-level {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.rank-time {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  flex-shrink: 0;
}
</style>
