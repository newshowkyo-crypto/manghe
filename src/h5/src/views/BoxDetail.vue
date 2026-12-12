<template>
  <div class="box-detail">
    <van-nav-bar :title="$t('boxDetails.title')" left-arrow @click-left="$router.back()">
      <template #right>
        <!-- N39（G-75）：分享入口——系统分享面板优先，不支持/失败则复制链接并提示（AbortError 用户取消不提示） -->
        <button class="share-btn" type="button" :aria-label="$t('common.share')" @click="shareBox">
          <van-icon name="share-o" />
        </button>
      </template>
    </van-nav-bar>
    
    <div v-if="box" class="detail-content">
      <header class="summary">
        <img :src="coverSrc" class="cover" alt="" loading="eager" fetchpriority="high" decoding="async" @error="coverStep++" />
        <div>
          <h2>{{ box.name }}</h2>
          <div class="price">{{ fmtMx(Math.round(Number(box.price || 0) * 100)) }}</div>
          <p class="desc">{{ box.desc_text || $t('boxDetails.no_desc') }}</p>
          <div class="stock-info">
            <van-tag :type="box.status === 1 ? 'success' : 'danger'">
              {{ box.status === 1 ? $t('boxDetails.on_sale') : $t('boxDetails.off_sale') }}
            </van-tag>
            <span v-if="box.stock !== undefined && box.stock !== null">
              {{ $t('boxDetails.stock') }}: {{ box.stock === -1 ? $t('boxDetails.stock_infinite') : box.stock }}
            </span>
          </div>
        </div>
      </header>

      <!-- {{ $t('boxDetails.prize_pool') }} -->
      <div class="goods-section">
        <div class="goods-head">
          <h3>{{ $t('boxDetails.prize_pool') }}</h3>
          <span>{{ $t('boxDetails.rate') }}</span>
        </div>
        <div class="goods-list">
          <div class="goods-item" v-for="g in box.goods" :key="g.id">
            <PrizeImage :src="g.goods_image" :name="g.goods_name" class="goods-img" />
            <div class="goods-info">
              <div class="goods-name">{{ g.goods_name }}</div>
              <van-tag plain :type="levelColor(g.goods_level)">{{ levelLabel(g.goods_level) || 'N' }}</van-tag>
            </div>
            <strong class="goods-rate">{{ g.rate }}%</strong>
          </div>
        </div>
      </div>

      <!-- {{ $t('boxDetails.probability_snapshot') }} -->
      <div ref="snapshotSection" class="snapshot-section">
        <p v-if="snapshotError" class="snapshot-error" role="alert">
          <strong>{{ $t('boxDetails.no_probability_snapshot') }}</strong>
          <span v-if="snapshotError !== $t('boxDetails.no_probability_snapshot')">{{ snapshotError }}</span>
        </p>
        <van-button plain class="snapshot-btn" @click="viewSnapshot">{{ $t('boxDetails.view_snapshot') }}</van-button>
      </div>
      
      <!-- {{ $t('common.buy') }} -->
      <!-- MX 双轨（K02）：isMx 走 fair/open 新流程 -->
      <div v-if="isMx" class="mx-open-bar">
        <div class="mx-wallet" v-if="wallet">
          <span>{{ $t('mx.balance') }}: <b>{{ fmtMx(wallet.balance) }}</b></span>
          <button type="button" class="mx-odds-link" @click="$router.push('/fair/box/' + route.params.id)">{{ $t('mx.view_odds') }}</button>
        </div>
        <div class="mx-counts">
          <button type="button" :aria-pressed="mxCount === n" v-for="n in [1, 3, 5, 10]" :key="n" class="mx-count" :class="{ active: mxCount === n }" @click="mxCount = n">
            ×{{ n }}
          </button>
        </div>
        <div class="mx-total" aria-live="polite">{{ $t('mx.total') }}: <b>{{ fmtMx((mxCfg ? mxCfg.price_cents : 0) * mxCount) }}</b></div>
        <van-button type="primary" round block class="mx-open-btn" :disabled="!canBuy" :loading="submitting" @click="handleMxOpen">
          {{ $t('mx.open_now') }}
        </van-button>
        <van-button v-if="wallet && wallet.balance < (mxCfg ? mxCfg.price_cents : 0) * mxCount" plain block class="mx-recharge" to="/pay/mx">
          {{ $t('mx.go_recharge') }}
        </van-button>
      </div>
    </div>
    
    <div v-else-if="loading" class="loading-state">
      <van-loading size="24" />
    </div>
    
    <van-empty v-else :description="$t('common.no_data')" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast, showDialog } from 'vant'
import api, { userFacingMsg } from '../utils/api'
import { useUserStore } from '../stores/user'
import {useI18n} from 'vue-i18n'
import { fmtMinor } from '../utils/money' // L01：补 F02 漏导入（MX 购买栏 fmtMx 用到，缺失会白屏）
import { levelLabel } from '../utils/labels' // C5：奖品等级内部值 → 本地化标签
const {t}=useI18n()

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const box = ref(null)
const loading = ref(true)
const submitting = ref(false)

// ===== MX 双轨（任务卡 K02）：/api/fair/box/:id 可达即 MX 盒 =====
const isMx = ref(false)
const mxCfg = ref(null) // {price_cents, ev_cents, guarantee, seed_hash}
const wallet = ref(null)
const mxCount = ref(1)
const mxSeed = ref('mx-' + Math.random().toString(36).slice(2, 10))

const fmtMx = (cents) => fmtMinor(cents)

// N39（G-75）：分享固定走不含 hash 的服务端分享页（抓取工具可见 og 标签）；
// 优先系统分享面板；不支持或以非 AbortError 失败 → 复制到剪贴板并提示 Copiado；用户取消不提示
const shareBox = async () => {
  const url = window.location.origin + '/api/share/box/' + route.params.id
  const title = box.value ? box.value.name : 'Caja Misteriosa MX'
  try {
    if (navigator.share) {
      await navigator.share({ title, url })
      return
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return // 用户取消：不提示也不复制
  }
  try {
    await navigator.clipboard.writeText(url)
    showToast(t('common.copy_success'))
  } catch (e) { /* 剪贴板不可用：静默 */ }
}

const loadMx = async () => {
  try {
    const r = await api.get(`/fair/box/${route.params.id}`)
    if (r.code === 200 && r.data) {
      isMx.value = true
      // /fair/box/:id 返回的价格字段是 price_mx（分）；此前按 price_cents 取值恒为 undefined →
      // 购买栏总价恒显示为 0、「余额不足显示去充值」的判断恒为假
      mxCfg.value = { price_cents: r.data.price_cents ?? r.data.price_mx, ev_cents: r.data.ev_mx, guarantee: r.data.guarantee, seed_hash: r.data.server_seed_hash }
      // 钱包接口需登录：游客不发请求（原为发请求拿 401；本页是投放落地页，访客量最大），余额到购买时再引导
      if (userStore.isLoggedIn) {
        try {
          const w = await api.get('/member/wallet')
          wallet.value = w.data
        } catch (e) { /* 失败：购买时引导 */ }
      }
    }
  } catch (e) { /* 非 MX 盒走旧轨 */ }
}

const handleMxOpen = async () => {
  if (!userStore.isLoggedIn) {
    showToast(t('common.login_required'))
    // 带上当前盒子：登录 / 注册后回到这里继续购买
    return router.push({ path: '/login', query: { redirect: route.fullPath } })
  }
  if (submitting.value) return
  submitting.value = true
  try {
    const r = await api.post('/fair/open', { box_id: Number(route.params.id), client_seed: mxSeed.value, count: mxCount.value })
    if (r.code === 200) {
      try { localStorage.setItem('mx_first_open_done', '1') } catch (e) { /* ignore */ }
      sessionStorage.setItem('mx_open_result', JSON.stringify({ ...r.data, box_name: box.value ? box.value.name : '', box_id: Number(route.params.id) }))
      router.push('/fair/open/' + route.params.id)
    } else if (r.code === 422 && /INSUFFICIENT|saldo/i.test(r.msg || '')) {
      // 按钮写明动作（去充值），不用笼统的「确认」
      showDialog({ title: t('mx.insufficient_title'), message: t('mx.insufficient_msg'), confirmButtonText: t('mx.go_recharge') })
        .then(() => router.push('/pay/mx')).catch(() => {})
    } else {
      showToast(userFacingMsg(r.msg, 'common.operation_fail'))
    }
  } catch (e) {
    if (!e.handled) showToast(userFacingMsg(e.message, 'common.network_error'))
  } finally {
    submitting.value = false
  }
}

// 占位图与头图兜底都用本地素材，不依赖外部服务
const localPlaceholder = '/assets/mx/placeholder.svg'
const coverStep = ref(0)
const coverSrc = computed(() => {
  if (coverStep.value >= 2) return localPlaceholder
  if (coverStep.value === 1) return '/assets/mx/cat/box.svg'
  const id = route.params.id
  const extension = id >= 8001 && id <= 8012 ? 'webp' : 'svg'
  return box.value?.cover_image || `/assets/mx/box/${id}.${extension}`
})

// 购买资格检查（LOOP-K N02：旧轨已删，只剩 MX 开盒按钮）
const canBuy = computed(() => isMx.value)

const levelColor = (level) => {
  const map = { 'SSR': 'danger', 'SR': 'warning', 'R': 'primary', 'N': 'default' }
  return map[level] || 'default'
}

const loadBox = async () => {
  loading.value = true
  try {
    const res = await api.get(`/box/detail/${route.params.id}`)
    if(res.code!==200 || !res.data)throw Error(userFacingMsg(res.msg, 'common.network_error'))
    box.value = res.data
  } catch (e) {
    console.error('Failed to load box:', e)
    if (!e.handled) showToast(userFacingMsg(e.message, 'boxDetails.load_failed'))
  } finally {
    loading.value = false
  }
}

const snapshotSection = ref(null)
const snapshotError = ref('')
const viewSnapshot = async () => {
  snapshotError.value = ''
  try {
    const res = await api.get('/box/probability_snapshot', { params:{blind_box_id:Number(route.params.id)} })
    const version=res.code===200 && Array.isArray(res.data)?res.data.find(v=>v.id===box.value.probability?.version_id):null
    if (version) {
      showDialog({
        title: t('boxDetails.probability_snapshot'),
        message: `${version.version_code}\nSHA-256: ${version.snapshot_hash}`
      })
    } else {
      snapshotError.value = userFacingMsg(res.msg, 'boxDetails.no_probability_snapshot')
    }
  } catch (e) {
    snapshotError.value = t('boxDetails.no_probability_snapshot')
  }
  if (snapshotError.value) {
    await nextTick()
    snapshotSection.value?.scrollIntoView({ block: 'center' })
  }
}

onMounted(async () => {
  await loadMx()
  await loadBox()
})
</script>

<style scoped>
.box-detail { min-height: 100vh; background: var(--bg-subtle); }
/* N39：分享按钮可点元素本体 ≥44x44（G-72），图标颜色跟随导航栏文字 */
.share-btn { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; padding: 0; color: inherit; cursor: pointer; font-size: 18px; }
.detail-content { padding: 16px 16px 0; overflow-wrap: anywhere; }
.summary { display: grid; grid-template-columns: 37% 1fr; gap: 16px; align-items: center; }
.cover { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 14px; background: var(--bg-muted); }
h2 { font-size: 20px; letter-spacing: -.03em; }
.price { color: var(--brand-primary-text); font-size: 23px; font-weight: 700; margin: 4px 0; }
.desc, .stock-info, .goods-head span { color: var(--text-secondary); font-size: 13px; line-height: 1.45; }
.stock-info { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin-top: 8px; }
.goods-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 22px 0 10px; }
.goods-head h3 { font-size: 17px; }
.goods-list { background: var(--bg-card-solid); border-radius: 14px; padding: 0 12px; }
.goods-item { display: flex; align-items: center; gap: 10px; padding: 10px 0; }
.goods-item + .goods-item { border-top: 1px solid var(--divider); }
.goods-img { flex: none; width: 48px; height: 48px; border-radius: 8px; object-fit: contain; padding: 3px; }
.goods-info { flex: 1; min-width: 0; }
.goods-name { font-size: 14px; font-weight: 500; margin-bottom: 4px; line-height: 1.35; }
.goods-rate { font-size: 14px; font-variant-numeric: tabular-nums; }
.loading-state { display: flex; justify-content: center; padding: 40px; }
.snapshot-section { padding: 16px 0; text-align: center; }
.snapshot-error { display: grid; gap: 4px; text-align: start; margin-bottom: 10px; padding: 12px; border-inline-start: 3px solid var(--warning); background: var(--bg-card-solid); font-size: 14px; line-height: 1.45; }
.snapshot-error strong { color: var(--warning); }
.snapshot-btn { min-height: 44px; max-width: 100%; height: auto; padding-block: 10px; border-radius: 10px; }

/* 操作栏参与正常布局，余额不足时多出的操作也不会盖住最后一行。 */
.mx-open-bar {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  align-items: center;
  margin: 0 -16px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color-strong);
}
.mx-wallet, .mx-counts, .mx-recharge { grid-column: 1 / -1; }
.mx-wallet { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; }
.mx-odds-link { color: var(--info); background: none; border: none; cursor: pointer; min-height: 44px; }
.mx-counts { display: flex; gap: 8px; }
.mx-count {
  flex: 1;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color-strong);
  border-radius: 10px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
  min-height: 44px;
}
.mx-count.active { border: 2px solid var(--brand-primary-text); background: var(--brand-primary-light); color: var(--brand-primary-text); }
.mx-total { font-size: 13px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.mx-total b { display: block; font-size: 18px; margin-top: 2px; color: var(--text-primary); }
.mx-open-btn { min-height: 48px; font-size: 16px; font-weight: 700; }
@media (max-height: 520px) {
  .mx-open-bar { position: static; }
}
</style>
