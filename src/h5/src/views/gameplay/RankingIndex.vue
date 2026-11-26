<template>
  <div class="ranking-index">
    <van-nav-bar :title="t('rankingIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 分类 Tab -->
    <van-tabs v-model:active="activeTab" sticky animated color="var(--brand-primary-text)">
      <van-tab v-for="tab in tabs" :key="tab.key" :title="tab.name" :name="tab.key">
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
          <van-empty image="error" :description="t('rankingIndex.load_failed')">
            <van-button type="primary" round @click="loadData">{{ t('rankingIndex.reload') }}</van-button>
          </van-empty>
        </div>

        <!-- 空状态 -->
        <van-empty v-else-if="!rankList.length" :description="t('rankingIndex.empty')" />

        <!-- 排行列表 -->
        <div v-else class="rank-list">
          <!-- 前三名卡片 -->
          <div class="top-three" v-if="rankList.length >= 3">
            <div
              class="top-card"
              :class="`rank-${item.rank}`"
              v-for="item in rankList.slice(0, 3)"
              :key="item.rank"
            >
              <div class="top-avatar">
                <van-icon :name="rankIcon(item.rank)" size="28" :color="rankColor(item.rank)" />
              </div>
              <div class="top-name ellipsis">{{ item.nickname || t('rankingIndex.anonymous') }}</div>
              <div class="top-value">{{ item.value ?? 0 }}</div>
              <div class="top-label">{{ tabs.find(t => t.key === activeTab)?.unit || '' }}</div>
            </div>
          </div>

          <!-- 其余排名 -->
          <div
            class="rank-item"
            v-for="item in rankList.slice(3)"
            :key="item.rank"
          >
            <div class="rank-num">{{ item.rank }}</div>
            <div class="rank-info">
              <div class="rank-name ellipsis">{{ item.nickname || t('rankingIndex.anonymous') }}</div>
              <div class="rank-value">{{ item.value ?? 0 }} {{ tabs.find(t => t.key === activeTab)?.unit || '' }}</div>
            </div>
          </div>
        </div>
      </van-tab>
    </van-tabs>

    <!-- 我的排名 -->
    <div class="my-rank-bar" v-if="myRank">
      <span class="my-rank-num">{{ t('rankingIndex.my_rank_label', { rank: myRank.rank }) }}</span>
      <span class="my-rank-value">{{ myRank.value ?? 0 }} {{ tabs.find(t => t.key === activeTab)?.unit || '' }}</span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const tabs = computed(() => [
  { key: 'consume', name: t('rankingIndex.tab_consume'), unit: t('rankingIndex.unit_yuan') },
  { key: 'lucky', name: t('rankingIndex.tab_lucky'), unit: t('rankingIndex.unit_times') },
  { key: 'invite', name: t('rankingIndex.tab_invite'), unit: t('rankingIndex.unit_people') },
])

const activeTab = ref('consume')
const rankList = ref([])
const myRank = ref(null)
const loading = ref(true)
const error = ref(false)

const rankIcon = (rank) => {
  return 'medal-o'
}

const rankColor = (rank) => {
  const map = { 1: '#FFD700', 2: '#C0C0C0', 3: '#CD7F32' }
  return map[rank] || 'var(--text-placeholder)'
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/ranking/index', { params: { type: activeTab.value } })
    rankList.value = res.data?.list || res.data?.ranks || res.data || []
    myRank.value = res.data?.my_rank || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

watch(activeTab, () => {
  loadData()
})

onMounted(loadData)
</script>

<style scoped>
.ranking-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 60px;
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

.top-three {
  display: flex;
  justify-content: space-around;
  align-items: flex-end;
  margin-bottom: 20px;
  padding: 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.top-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
}
.top-avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--bg-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}
.top-card.rank-1 .top-avatar {
  width: 68px;
  height: 68px;
  background: linear-gradient(135deg, #FFF8E1, #FFE082);
  box-shadow: 0 4px 12px rgba(255, 215, 0, 0.3);
}
.top-card.rank-2 .top-avatar {
  background: linear-gradient(135deg, #F5F5F5, #E0E0E0);
}
.top-card.rank-3 .top-avatar {
  background: linear-gradient(135deg, #FFF3E0, #FFCC80);
}
.top-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
  max-width: 80px;
}
.top-value {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.top-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.rank-item {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.rank-num {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--bg-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-sm);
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
.rank-value {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.my-rank-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 12px 15px;
  background: var(--brand-gradient);
  color: var(--c-on-light);
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
}
.my-rank-num {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.my-rank-value {
  font-size: var(--fs-sm);
}
</style>
