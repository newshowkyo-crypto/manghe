<template>
  <div class="box-detail">
    <van-nav-bar :title="$t('boxDetails.title')" left-arrow @click-left="$router.back()" />
    
    <div v-if="box" class="detail-content">
      <img :src="box.cover_image || localPlaceholder" class="cover" loading="lazy" />
      <h2>{{ box.name }}</h2>
      <div class="price">{{ $formatCurrency(box.price) }}</div>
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
              <van-tag :type="levelColor(g.goods_level)">{{ g.goods_level || 'N' }}</van-tag>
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
      <div class="buy-bar">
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
const {t}=useI18n()

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const box = ref(null)
const buyCount = ref(1)
const loading = ref(false)
const submitting = ref(false)
const pending=ref(null),intentKey='v6-box-purchase-'+route.params.id

// 本地占位图（避免外部服务依赖）
const localPlaceholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EGoods%3C/text%3E%3C/svg%3E'

const totalPrice = computed(() => box.value ? ((box.value.price / 100) * buyCount.value).toFixed(2) : '0.00')

// 购买资格检查
const canBuy = computed(() => {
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

onMounted(loadBox)
</script>

<style scoped>
.box-detail { min-height: 100vh; background: #f5f5f5; padding-bottom: 60px; }
.detail-content { padding: 15px; }
.cover { width: 100%; height: 200px; object-fit: cover; border-radius: 10px; }
h2 { margin: 10px 0 5px; }
.price { color: #ee0a24; font-size: 20px; font-weight: bold; }
.desc { color: #666; font-size: 14px; margin: 5px 0 15px; }

.goods-section { margin-top: 20px; }
.goods-section h3 { font-size: 16px; margin-bottom: 10px; }
.goods-list { display: grid; gap: 8px; }
.goods-item {
  display: flex;
  background: #fff;
  border-radius: 8px;
  padding: 8px;
  align-items: center;
}
.goods-img { width: 60px; height: 60px; border-radius: 6px; margin-right: 10px; }
.goods-info { flex: 1; }
.goods-name { font-size: 14px; margin-bottom: 4px; }
.goods-rate { font-size: 12px; color: #999; margin-top: 2px; }

.stock-info {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0;
}
.stock-text {
  font-size: 14px;
  color: #666;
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
  background: #fff;
  border-top: 1px solid #eee;
  align-items: center;
}
</style>
