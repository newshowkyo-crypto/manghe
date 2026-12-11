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
      <img :src="coverSrc" class="cover" alt="" loading="eager" fetchpriority="high" decoding="async" @error="coverStep++" />
      <h2>{{ box.name }}</h2>
      <!-- 盲盒价格以比索（主单位）存储，这里换算成分走站点币种格式化：与下方购买栏同一种写法（此前头部按界面语言取货币符号，英文界面显示的是美元符号，购买栏显示的是比索符号） -->
      <div class="price">{{ fmtMx(Math.round(Number(box.price || 0) * 100)) }}</div>
      <p class="desc">{{ box.desc_text || $t('boxDetails.no_desc') }}</p>
      
      <!-- {{ $t('boxDetails.stock_status') }} -->
      <div class="stock-info">
        <van-tag :type="box.status === 1 ? 'success' : 'danger'">
          {{ box.status === 1 ? $t('boxDetails.on_sale') : $t('boxDetails.off_sale') }}
        </van-tag>
        <span v-if="box.stock !== undefined && box.stock !== null" class="stock-text">
          {{ $t('boxDetails.stock') }}: {{ box.stock === -1 ? $t('boxDetails.stock_infinite') : box.stock }}
        </span>
      </div>
      
      <!-- {{ $t('boxDetails.prize_pool') }} -->
      <div class="goods-section">
        <h3>{{ $t('boxDetails.prize_pool') }}</h3>
        <div class="goods-list">
          <div class="goods-item" v-for="g in box.goods" :key="g.id">
            <img :src="goodsImg(g)" class="goods-img" :class="{ 'is-thumb': !g.goods_image && goodsImgStep(g) === 0 }" loading="lazy" decoding="async" :alt="g.goods_name" @error="onGoodsImgError(g)" />
            <div class="goods-info">
              <div class="goods-name">{{ g.goods_name }}</div>
              <van-tag :type="levelColor(g.goods_level)">{{ levelLabel(g.goods_level) || 'N' }}</van-tag>
              <div class="goods-rate">{{ $t('boxDetails.rate') }}: {{ g.rate }}%</div>
            </div>
          </div>
        </div>
      </div>
      
      <!-- {{ $t('boxDetails.probability_snapshot') }} -->
      <div class="snapshot-section">
        <van-button plain class="snapshot-btn" @click="viewSnapshot">{{ $t('boxDetails.view_snapshot') }}</van-button>
      </div>
      
      <!-- {{ $t('common.buy') }} -->
      <!-- MX 双轨（K02）：isMx 走 fair/open 新流程 -->
      <div v-if="isMx" class="mx-open-bar">
        <div class="mx-wallet" v-if="wallet">
          <span>{{ $t('mx.balance') }}: <b>{{ fmtMx(wallet.balance) }}</b></span>
          <span class="mx-odds-link" @click="$router.push('/fair/box/' + route.params.id)">{{ $t('mx.view_odds') }}</span>
        </div>
        <div class="mx-counts">
          <div v-for="n in [1, 3, 5, 10]" :key="n" class="mx-count" :class="{ active: mxCount === n }" @click="mxCount = n">
            ×{{ n }}
          </div>
        </div>
        <div class="mx-total">{{ $t('mx.total') }}: <b>{{ fmtMx((mxCfg ? mxCfg.price_cents : 0) * mxCount) }}</b></div>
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
import { ref, computed, onMounted } from 'vue'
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
const loading = ref(false)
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
// 奖品行取图（/box/detail 的 goods[].id 就是奖品 id）：接口图 → 本地商品缩略图 → 余额类奖品用现金品类图 → 占位图。
// 缩略图加载失败（该奖品不在本地素材清单里）时逐级回退，记下每一行退到第几步
const goodsImgFallback = ref(new Map())
const goodsImgStep = (g) => goodsImgFallback.value.get(g.id) || 0
const goodsImg = (g) => {
  if (g.goods_image) return g.goods_image
  const step = goodsImgStep(g)
  if (step === 0) return `/assets/mx/goods-thumb/${g.id}.webp`
  if (step === 1 && g.goods_level === 'CASH') return '/assets/mx/cat/cash.svg'
  return localPlaceholder
}
const onGoodsImgError = (g) => {
  const next = new Map(goodsImgFallback.value)
  next.set(g.id, goodsImgStep(g) + 1)
  goodsImgFallback.value = next
}
// 头图兜底链（纯前端静态映射，不改接口）。本组件不新增 import：既有闸门测试按固定依赖表装载本文件。
// 接口 cover_image → /assets/mx/box/{id}.svg（8001–8012 有专属封面）→ 品类图 → 占位图
const coverStep = ref(0)
const coverSrc = computed(() => {
  if (coverStep.value >= 2) return localPlaceholder
  if (coverStep.value === 1) return '/assets/mx/cat/box.svg'
  return (box.value && box.value.cover_image) || `/assets/mx/box/${route.params.id}.svg`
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

const viewSnapshot = async () => {
  try {
    const res = await api.get('/box/probability_snapshot', { params:{blind_box_id:Number(route.params.id)} })
    const version=res.code===200 && Array.isArray(res.data)?res.data.find(v=>v.id===box.value.probability?.version_id):null
    if (version) {
      showDialog({
        title: t('boxDetails.probability_snapshot'),
        message: `${version.version_code}\nSHA-256: ${version.snapshot_hash}`
      })
    } else {
      showToast(userFacingMsg(res.msg, 'boxDetails.no_probability_snapshot'))
    }
  } catch (e) {
    showToast(t('boxDetails.no_probability_snapshot'))
  }
}

onMounted(async () => {
  await loadMx()
  await loadBox()
})
</script>

<style scoped>
/* 底部固定购买栏约 180px 高：留出等量的底部内边距，避免最后一段内容被购买栏盖住 */
.box-detail { min-height: 100vh; background: var(--bg-subtle); padding-bottom: calc(190px + env(safe-area-inset-bottom)); }
/* N39：分享按钮可点元素本体 ≥44x44（G-72），图标颜色跟随导航栏文字 */
.share-btn { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; padding: 0; color: inherit; cursor: pointer; font-size: 18px; }
.detail-content { padding: 15px; }
/* 头图 4:3：盒子封面是 800×800 的方形插画（主体占 18%–84% 高度），此前 16:10 会把顶部的图标裁掉 */
.cover { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 16px; background: var(--bg-muted); }
h2 { margin: 12px 0 5px; color: var(--text-primary); font-size: 20px; font-weight: 700; }
/* 价格用品牌强调色（与首页 / 商店一致）；--danger 留给错误与下架语义 */
.price { color: var(--brand-primary-text); font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums; }
.desc { color: var(--text-secondary); font-size: 14px; margin: 5px 0 15px; }

.goods-section { margin-top: 20px; }
.goods-section h3 { font-size: 16px; margin-bottom: 10px; color: var(--text-primary); }
.goods-list { display: grid; gap: 8px; }
.goods-item {
  display: flex;
  background: var(--bg-card-solid);
  border-radius: 8px;
  padding: 8px;
  align-items: center;
}
.goods-img { flex: none; width: 64px; height: 64px; border-radius: 8px; margin-right: 10px; object-fit: cover; background: var(--bg-muted); }
/* 本地商品缩略图保持原始比例完整显示（不裁切商品），底色与行卡片一致 */
.goods-img.is-thumb { object-fit: contain; background: var(--bg-page); }
.goods-info { flex: 1; }
.goods-name { font-size: 14px; margin-bottom: 4px; color: var(--text-primary); }
.goods-rate { font-size: 12px; color: var(--text-secondary); margin-top: 2px; font-variant-numeric: tabular-nums; }

.stock-info {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0;
}
.stock-text {
  font-size: 14px;
  color: var(--text-secondary);
}

.loading-state {
  display: flex;
  justify-content: center;
  padding: 40px;
}

.snapshot-section { margin: 15px 0; text-align: center; }
.snapshot-btn { height: 44px; border-radius: 12px; }

.mx-open-bar {
  position: fixed;
  bottom: 0; left: 0; right: 0;
  max-width: 500px; margin: 0 auto;
  background: var(--bg-card-solid); border-top: 1px solid var(--divider);
  padding: 10px 15px calc(10px + env(safe-area-inset-bottom));
}
.mx-wallet { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 8px; color: var(--text-primary); }
.mx-odds-link { color: var(--info); cursor: pointer; min-height: 44px; display: inline-flex; align-items: center; }
.mx-counts { display: flex; gap: 8px; margin-bottom: 8px; }
.mx-count { flex: 1; text-align: center; border: 1px solid var(--border-color-strong); border-radius: 10px; padding: 8px 0; font-weight: 700; color: var(--text-primary); cursor: pointer; min-height: 44px; display: flex; align-items: center; justify-content: center; }
.mx-count.active { border-color: var(--brand-primary-text); background: var(--brand-primary-light); color: var(--brand-primary-text); }
.mx-total { font-size: 14px; margin-bottom: 8px; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.mx-total b { font-size: 16px; font-weight: 800; }
.mx-open-btn { height: 48px; font-size: 16px; font-weight: 800; }
.mx-recharge { margin-top: 8px; }
</style>
