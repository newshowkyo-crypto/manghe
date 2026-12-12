<template>
  <div class="home">
    <header class="home-header">
      <h1>{{ $t('app.name') }}</h1>
      <LanguagePicker compact />
    </header>
    <!-- 下拉刷新 -->
    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <!-- 轮播 -->
      <van-swipe class="banner" :class="{ 'banner-compact': useCompactBanner }" :style="{ aspectRatio: bannerRatio }" :autoplay="3000" indicator-color="var(--c-on-light)">
        <van-swipe-item v-for="img in banners" :key="img.id" @click="img.link ? goBanner(img.link) : null"
          :role="img.link ? 'link' : undefined" :tabindex="img.link ? 0 : undefined"
          :aria-label="img.link ? (img.title || img.link) : undefined" @keydown.enter="img.link && goBanner(img.link)">
          <img :src="img.url" class="banner-img" alt="" loading="eager" fetchpriority="high" decoding="async" />
        </van-swipe-item>
      </van-swipe>

      <!-- 中奖滚动：榜单有数据才显示，图标 / 跑马灯 / 容器共用同一个 v-if -->
      <div class="scroll-news" v-if="noticeTop.length">
        <van-icon name="volume-o" size="16" color="var(--danger)" />
        <van-notice-bar background="transparent" :scrollable="true">
          {{ $t('home.notice_top_win', { who: noticeTop[0].who, prize: noticeTop[0].prize }) }}
        </van-notice-bar>
      </div>

      <!-- 热门盲盒（MX 主区：K01 改造——fair/list + MxBoxCard） -->
      <div class="section-title">
        <h2>{{ $t('home.hot') }}</h2>
        <van-button class="all-btn" size="small" plain :aria-expanded="showAll" @click="showAll = !showAll">
          {{ showAll ? $t('home.less') : $t('home.more') }} <van-icon :name="showAll ? 'arrow-up' : 'arrow-down'" aria-hidden="true" />
        </van-button>
      </div>

      <!-- 骨架屏：贴合盒卡布局（1:1 封面 + 名称行 + 价格行），沿用 .skeleton 的 shimmer -->
      <div v-if="loading" class="box-grid sk-grid">
        <div class="sk-card" v-for="i in 4" :key="i">
          <div class="sk-cover skeleton"></div>
          <div class="sk-line skeleton" style="width: 62%"></div>
          <div class="sk-line skeleton" style="width: 40%"></div>
        </div>
      </div>

      <!-- MX 盲盒列表（fair 内核盒）；首屏内的前 4 张卡封面不等懒加载 -->
      <div v-else class="box-grid">
        <MxBoxCard v-for="(box, i) in visibleBoxes" :key="box.id" :box="box" :currency="box.currency" :eager="i < 4"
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
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../utils/api'
import MxBoxCard from '../components/home/MxBoxCard.vue'
import ActivityBanner from '../components/home/ActivityBanner.vue'
import DailyFreeTimer from '../components/home/DailyFreeTimer.vue'
import TopWinners from '../components/home/TopWinners.vue'
import LanguagePicker from '../components/common/LanguagePicker.vue'

const router = useRouter()
const loading = ref(true)
const refreshing = ref(false)
// H02：banner 接口拉取（空/失败→静态 3 张兜底，MX 零回归）
const BANNER_FALLBACK = [
  { id: 1, url: '/assets/mx/banner/banner-1.svg' },
  { id: 2, url: '/assets/mx/banner/banner-2.svg' },
  { id: 3, url: '/assets/mx/banner/banner-3.svg' }
]
const banners = ref([...BANNER_FALLBACK])
const bannerLink = ref(null)
// N38（G-74）：轮播容器宽高比经公开配置键 banner_ratio 下发（sys_config，值形如 "16 / 9"）；
// 键不存在、非字符串或不合法一律回落 16 / 9；请求失败同样静默回落
const bannerRatio = ref('16 / 9')
const useCompactBanner = computed(() => bannerRatio.value === '16 / 9' &&
  banners.value.every((item, i) => item.url === BANNER_FALLBACK[i]?.url))
const BANNER_RATIO_RE = /^\s*([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})\s*$/
async function loadBannerRatio() {
  try {
    const r = await api.get('/config/system')
    const v = r.data && r.data.banner_ratio
    if (typeof v === 'string' && BANNER_RATIO_RE.test(v)) bannerRatio.value = v.trim()
  } catch (e) { /* 静默回落 16 / 9 */ }
}
loadBannerRatio()
async function loadBanners() {
  try {
    const r = await api.get('/config/banners')
    const list = (r.data && r.data.banners) || []
    if (list.length) {
      banners.value = list
      bannerLink.value = list[0].link || null
    }
  } catch (e) { /* 静态兜底 */ }
}
loadBanners()

// 公告条：榜单首位中奖者（/campaign/leaderboard，与 TopWinners 各自请求一次；失败 / 无数据整条隐藏）
const noticeTop = ref([])
async function loadNoticeTop() {
  // 接口需登录：游客不发请求（原为发请求拿 401 后隐藏），公告条保持隐藏
  if (!localStorage.getItem('token')) return
  try {
    const r = await api.get('/campaign/leaderboard')
    noticeTop.value = (r.data && r.data.top) || []
  } catch (e) { /* 静默：不显示公告条 */ }
}
loadNoticeTop()

const goBoxDetail = (id) => {
  router.push(`/box/${id}`)
}

const goBanner = (link) => {
  if (link) window.location.href = link
}

const mxBoxes = ref([])
const showAll = ref(false) // LOOP-K N04（G-13）：「全部」在首页展开全部在售盒子，不跳商店
const visibleBoxes = computed(() => (showAll.value ? mxBoxes.value : mxBoxes.value.slice(0, 4)))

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
  background: var(--bg-subtle);
  padding-bottom: 20px;
  position: relative;
}

.home-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(6px + env(safe-area-inset-top)) 12px 6px 16px;
  gap: 6px;
  background: var(--bg-card-solid);
}
.home-header h1 { font-size: clamp(16px, 5vw, 21px); line-height: 1.15; letter-spacing: -.045em; }

/* 仅收紧内置横幅的上下留白，运营上传的图片仍按配置比例展示。 */
.banner-compact { max-height: 72px; background: var(--brand-primary); --van-swipe-indicator-size: 5px; }
.banner-compact :deep(.van-swipe__indicators) { bottom: 7px; }
.banner-compact .banner-img { object-position: 50% 53%; }

.banner {
  /* N38：容器高度由 aspect-ratio 内联绑定（banner_ratio 配置，缺省 16 / 9），不写死高度 */
  width: 100%;
}

.banner [role="link"] { cursor: pointer; outline-offset: -3px; }
.banner-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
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
  padding: 6px 16px;
}
.section-title h2 { font-size: 20px; letter-spacing: -.03em; }
.section-title .all-btn {
  min-width: 44px;
  background: transparent;
  border: none;
  padding-inline: 10px 2px;
  font-size: 14px;
  font-weight: 600;
  color: var(--brand-primary-text);
}
.box-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 12px;
  padding: 0 16px 20px;
}
.sk-card { background: var(--bg-card-solid); border-radius: 14px; overflow: hidden; padding-bottom: 50px; }
.sk-cover { aspect-ratio: 1; border-radius: 0; }
.sk-line { height: 16px; margin: 10px 12px 0; }
</style>
