<template>
  <div class="box-detail">
    <van-nav-bar :title="$t('boxDetails.title')" left-arrow @click-left="$router.back()" />
    
    <div v-if="box" class="detail-content">
      <img :src="box.cover_image || localPlaceholder" class="cover" loading="lazy" />
      <h2>{{ box.name }}</h2>
      <!-- blind_box.price 以「比索」存储（与全站其余 43 处一致须 divideBy100:false；默认除以 100 会把 299 比索显示成 2.99） -->
      <div class="price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</div>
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
            <img :src="g.goods_image || localPlaceholder" class="goods-img" loading="lazy" />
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
        <van-button size="small" plain @click="viewSnapshot">{{ $t('boxDetails.view_snapshot') }}</van-button>
      </div>
      
      <!-- {{ $t('common.buy') }} -->
      <!-- MX 双轨（K02）：isMx 走 fair/open 新流程 -->
      <div v-if="isMx" class="mx-buy-bar">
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
        <van-button type="danger" round block :disabled="!canBuy" :loading="submitting" @click="handleMxOpen">
          {{ $t('mx.open_now') }}
        </van-button>
        <van-button v-if="wallet && wallet.balance < (mxCfg ? mxCfg.price_cents : 0) * mxCount" plain block class="mx-recharge" to="/pay/mx">
          {{ $t('mx.go_recharge') }}
        </van-button>
      </div>
      <div v-else class="buy-bar">
        <van-stepper v-model="buyCount" min="1" max="10" :disabled="!canBuy || !!pending" />
        <van-button
          type="danger"
          round
          :disabled="!canBuy"
          :loading="submitting"
          @click="handleBuy"
        >
          {{ pending?$t('common.retry'):$t('boxDetails.draw_now') }} (CNY {{ totalPrice }})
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
import api from '../utils/api'
import { useUserStore } from '../stores/user'
import {useI18n} from 'vue-i18n'
import { fmtMinor } from '../utils/money' // L01：补 F02 漏导入（MX 购买栏 fmtMx 用到，缺失会白屏）
import { levelLabel } from '../utils/labels' // C5：奖品等级内部值 → 本地化标签
const {t}=useI18n()

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const box = ref(null)
const buyCount = ref(1)
const loading = ref(false)
const submitting = ref(false)
const pending=ref(null),intentKey='v6-box-purchase-'+route.params.id

// ===== MX 双轨（任务卡 K02）：/api/fair/box/:id 可达即 MX 盒 =====
const isMx = ref(false)
const mxCfg = ref(null) // {price_cents, ev_cents, guarantee, seed_hash}
const wallet = ref(null)
const mxCount = ref(1)
const mxSeed = ref('mx-' + Math.random().toString(36).slice(2, 10))

const fmtMx = (cents) => fmtMinor(cents)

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
    return router.push('/login')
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
      showDialog({ title: t('mx.insufficient_title'), message: t('mx.insufficient_msg') })
        .then(() => router.push('/pay/mx')).catch(() => {})
    } else {
      showToast(r.msg)
    }
  } catch (e) {
    showToast(e.message || t('common.network_error'))
  } finally {
    submitting.value = false
  }
}

// 本地占位图（避免外部服务依赖）
const localPlaceholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EGoods%3C/text%3E%3C/svg%3E'

const totalPrice = computed(() => box.value ? ((box.value.price / 100) * buyCount.value).toFixed(2) : '0.00')

// 购买资格检查
const canBuy = computed(() => {
  if (isMx.value) return true
  if (!box.value) return false
  if (box.value.status !== 1) return false
  // stock: -1=无限, 0=无库存, >0=具体库存
  if (box.value.stock === 0) return false
  return true
})

const levelColor = (level) => {
  const map = { 'SSR': 'danger', 'SR': 'warning', 'R': 'primary', 'N': 'default' }
  return map[level] || 'default'
}

const loadBox = async () => {
  loading.value = true
  try {
    const res = await api.get(`/box/detail/${route.params.id}`)
    if(res.code!==200 || !res.data)throw Error(res.msg || t('common.network_error'))
    box.value = res.data
    try{const saved=JSON.parse(sessionStorage.getItem(intentKey)||'null');if(saved?.request_id && saved.box_id===Number(route.params.id)){pending.value=saved;buyCount.value=saved.buy_count}}catch{sessionStorage.removeItem(intentKey)}
  } catch (e) {
    console.error('Failed to load box:', e)
    showToast(e.message || t('boxDetails.load_failed'))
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
      showToast(res.msg)
    }
  } catch (e) {
    showToast(t('boxDetails.no_probability_snapshot'))
  }
}

const handleBuy = async () => {
  if (!userStore.isLoggedIn) {
    return router.push('/login')
  }
  
  if (!canBuy.value) {
    showToast(box.value?.status !== 1 ? t('boxDetails.product_offline') : t('boxDetails.stock_insufficient'))
    return
  }
  
  if (submitting.value) return
  submitting.value = true
  
  try {
    // 一番赏模式：从 sessionStorage 读取箱号
    let yfsXiang = null
    try {
      const yfsData = JSON.parse(sessionStorage.getItem('yfs_pending') || 'null')
      if (yfsData?.box_id === Number(route.params.id) && yfsData?.xiang_number) {
        yfsXiang = yfsData.xiang_number
      }
    } catch {}
    
    if(!pending.value){pending.value={
      box_id: Number(route.params.id),
      buy_count: Number(buyCount.value),
      request_id: crypto.randomUUID(),
      ...(yfsXiang ? { play_type: 'yfs', xiang_number: yfsXiang } : {})
    };sessionStorage.setItem(intentKey,JSON.stringify(pending.value))}
    const res = await api.post('/order/create', pending.value)
    
    if (res.code === 200) {
      pending.value=null;sessionStorage.removeItem(intentKey)
      showToast(t('boxDetails.order_success'))
      router.push({ name: 'openBox', params: { orderNo: res.data.order_no } })
    } else {
      if([400,404,409].includes(res.code)){pending.value=null;sessionStorage.removeItem(intentKey)}
      showToast(res.msg)
    }
  } catch (e) {
    showToast(e.message || t('boxDetails.order_failed'))
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  await loadMx()
  await loadBox()
})
</script>

<style scoped>
.box-detail { min-height: 100vh; background: var(--bg-subtle); padding-bottom: 60px; }
.detail-content { padding: 15px; }
.cover { width: 100%; height: 200px; object-fit: cover; border-radius: 10px; }
h2 { margin: 10px 0 5px; color: var(--text-primary); }
.price { color: var(--danger); font-size: 20px; font-weight: bold; }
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
.goods-img { width: 60px; height: 60px; border-radius: 6px; margin-right: 10px; }
.goods-info { flex: 1; }
.goods-name { font-size: 14px; margin-bottom: 4px; color: var(--text-primary); }
.goods-rate { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }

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

.buy-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  display: flex;
  gap: 10px;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--divider);
  align-items: center;
}
.mx-buy-bar {
  position: fixed;
  bottom: 0; left: 0; right: 0;
  max-width: 500px; margin: 0 auto;
  background: var(--bg-card-solid); border-top: 1px solid var(--divider);
  padding: 10px 15px calc(10px + env(safe-area-inset-bottom));
}
.mx-wallet { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 8px; color: var(--text-primary); }
.mx-odds-link { color: var(--info); cursor: pointer; }
.mx-counts { display: flex; gap: 8px; margin-bottom: 8px; }
.mx-count { flex: 1; text-align: center; border: 1px solid var(--border-color-strong); border-radius: 8px; padding: 8px 0; font-weight: 700; color: var(--text-primary); cursor: pointer; }
.mx-count.active { border-color: var(--danger); background: var(--danger-light); color: var(--danger); }
.mx-total { font-size: 14px; margin-bottom: 8px; color: var(--text-primary); }
.mx-recharge { margin-top: 8px; }
</style>
