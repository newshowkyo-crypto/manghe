<template>
  <div class="home safe-area-bottom">
    <!-- 下拉刷新 -->
    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <!-- 轮播 -->
      <van-swipe class="banner" :autoplay="3000" indicator-color="#ee0a24">
        <van-swipe-item v-for="img in banners" :key="img.id">
          <img :src="img.url" class="banner-img" loading="lazy" />
        </van-swipe-item>
      </van-swipe>

      <!-- 玩法入口 -->
      <div class="game-nav">
        <div class="game-item touch-target press-feedback" v-for="g in gameTypes" :key="g.key" @click="goGame(g.key)">
          <van-icon :name="g.icon" size="28" :color="g.color" />
          <span>{{ $t(g.nameKey) }}</span>
        </div>
      </div>

      <!-- 中奖滚动 -->
      <div class="scroll-news">
        <van-icon name="volume-o" size="16" color="#ee0a24" />
        <van-notice-bar background="transparent" :scrollable="true">
          {{ $t('home.notice_won') }}
        </van-notice-bar>
      </div>

      <!-- 热门盲盒（MX 主区：K01 改造——fair/list + MxBoxCard） -->
      <div class="section-title">
        <span>{{ $t('home.hot') }}</span>
        <van-button size="small" plain to="/shop" hairline>{{ $t('common.all') }}</van-button>
      </div>

      <!-- 骨架屏 -->
      <div v-if="loading" class="skeleton-page">
        <div class="skeleton-card skeleton" v-for="i in 4" :key="i" />
      </div>

      <!-- MX 盲盒列表（fair 内核盒） -->
      <div v-else class="box-grid">
        <MxBoxCard v-for="box in mxBoxes" :key="box.id" :box="box"
          @open="goBoxDetail" @odds="(id) => router.push('/fair/box/' + id)" />
      </div>

      <van-empty v-if="!loading && mxBoxes.length === 0" :description="$t('common.no_data')" />

      <!-- 免费活动触发点（K05：freebox/daily_free） -->
      <DailyFreeTimer />

      <!-- 活动入口横幅（paid_today 真数据 + 三入口） -->
      <ActivityBanner />

      <!-- Top ganadores（真实流水） -->
      <TopWinners />
    </van-pull-refresh>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../utils/api'
import MxBoxCard from '../components/home/MxBoxCard.vue'
import ActivityBanner from '../components/home/ActivityBanner.vue'
import DailyFreeTimer from '../components/home/DailyFreeTimer.vue'
import TopWinners from '../components/home/TopWinners.vue'

const router = useRouter()
const loading = ref(false)
const refreshing = ref(false)
const banners = ref([
  { id: 1, url: '/assets/mx/banner/banner-1.svg' },
  { id: 2, url: '/assets/mx/banner/banner-2.svg' },
  { id: 3, url: '/assets/mx/banner/banner-3.svg' }
])

const gameTypes = [
  { key: 'normal', nameKey: 'game.normal', icon: 'gift-o', color: '#ee0a24' },
  { key: 'yfs', nameKey: 'game.yfs', icon: 'star-o', color: '#ff976a' },
  { key: 'ddp', nameKey: 'game.ddp', icon: 'friends-o', color: '#07c160' },
  { key: 'lord', nameKey: 'game.lord', icon: 'gem-o', color: '#1989fa' },
  { key: 'luckyBag', nameKey: 'game.luckyBag', icon: 'bag-o', color: '#7232dd' },
  { key: 'ring', nameKey: 'game.ring', icon: 'medal-o', color: '#f5a623' },
  { key: 'pt', nameKey: 'game.pt', icon: 'arrow-up', color: '#00bcd4' },
  { key: 'ranking', nameKey: 'game.ranking', icon: 'chart-trending-o', color: '#ee0a24' }
]

const goGame = (key) => {
  const routeMap = {
    normal: { name: 'shop' },
    yfs: { name: 'yfsList' },
    ddp: { name: 'ddpIndex' },
    lord: { name: 'lordIndex' },
    luckyBag: { name: 'luckyBagIndex' },
    ring: { name: 'ringIndex' },
    pt: { name: 'ptIndex' },
    ranking: { name: 'rankingIndex' }
  }
  if (routeMap[key]) {
    router.push(routeMap[key])
  }
}

const goBoxDetail = (id) => {
  router.push(`/box/${id}`)
}

const mxBoxes = ref([])

const loadData = async () => {
  loading.value = true
  try {
    // K01：MX 盒列表走 fair 内核（/api/fair/list，契约见 API-规格-B §2.1）
    const res = await api.get('/fair/list')
    mxBoxes.value = (res.data && res.data.boxes) || []
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

const onRefresh = async () => {
  await loadData()
  refreshing.value = false
}

onMounted(loadData)
</script>

<style scoped>
.home {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.banner {
  height: 150px;
}

.banner-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.game-nav {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  padding: 16px;
  background: var(--bg-card-solid);
  margin: 12px;
  border-radius: 12px;
}

.game-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}

.scroll-news {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: var(--bg-card-solid);
  margin: 0 12px 12px;
  border-radius: 8px;
}

.section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px;
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.box-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 0 16px;
}

.box-card {
  background: var(--bg-card-solid);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: var(--shadow-card);
}

.box-cover {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}

.box-name {
  padding: 8px 12px;
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.box-price {
  padding: 0 12px 12px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--brand-primary);
}
</style>
