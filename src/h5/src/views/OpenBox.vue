<template>
  <div class="open-box">
    <van-nav-bar :title="$t('openBox.title')" left-arrow @click-left="$router.back()" />
    
    <div class="open-content">
      <div v-if="!drawn && !error" class="waiting">
        <van-loading size="48" type="spinner" color="#ee0a24">{{ $t('openBox.drawing') }}</van-loading>
      </div>
      
      <van-empty v-else-if="error" :description="error"><van-button type="primary" :loading="submitting" @click="draw">{{ $t('common.retry') }}</van-button></van-empty>
      <div v-else class="result">
        <h2>{{ $t('openBox.congratulations', { count: prizes.length }) }}</h2>
        <div class="prize-grid">
          <div class="prize-card" v-for="p in prizes" :key="p.id">
            <img :src="p.goods_image || placeholder" class="prize-img" />
            <div class="prize-name">{{ p.goods_name }}</div>
            <van-tag :type="levelColor(p.goods_level)">{{ levelLabel(p.goods_level) || 'N' }}</van-tag>
            <div class="prize-value">{{ $t('openBox.value') }} {{ $formatCurrency(p.prize_value, { divideBy100: false }) }}</div>
          </div>
        </div>
        
        <div class="actions">
          <van-button type="primary" round @click="$router.push('/warehouse')">{{ $t('openBox.warehouse') }}</van-button>
          <van-button type="danger" plain round @click="$router.push('/')">{{ $t('openBox.continue') }}</van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import api from '../utils/api'
import { levelLabel } from '../utils/labels' // C5：奖品等级内部值 → 本地化标签
import {useI18n} from 'vue-i18n'
const {t}=useI18n()

const route = useRoute()
const router = useRouter()

const drawn = ref(false)
const prizes = ref([])
const error=ref(''),submitting=ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="150" height="150"%3E%3Crect fill="%23eee" width="150" height="150"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const levelColor = (level) => {
  const map = { 'SSR': 'danger', 'SR': 'warning', 'R': 'primary', 'N': 'default' }
  return map[level] || 'default'
}

async function draw(){
  if(submitting.value || drawn.value)return
  submitting.value=true;error.value=''
  try {
    const res = await api.post('/order/draw', { order_no: route.params.orderNo })
    if (res.code === 200) {
      prizes.value = res.data.prizes
      drawn.value = true
      // 首开打标（J23 PWA 安装奖励门控；fair 流程在 J26 onboarding 同步打标）
      try { localStorage.setItem('mx_first_open_done', '1') } catch (e) { /* ignore */ }
    } else {
      error.value=res.msg || t('common.operation_fail')
    }
  } catch (e) {
    error.value=t('common.network_error')
  }finally{submitting.value=false}
}
onMounted(draw)
</script>

<style scoped>
.open-box { min-height: 100vh; background: #1a1a2e; }
.open-content { padding: 20px; min-height: calc(100vh - 46px); }
.waiting {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 400px;
}
.result h2 { color: #fff; text-align: center; margin: 20px 0; }
.prize-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.prize-card {
  background: #fff;
  border-radius: 10px;
  padding: 10px;
  text-align: center;
}
.prize-img { width: 100%; height: 120px; object-fit: cover; border-radius: 8px; }
.prize-name { font-size: 14px; margin: 6px 0; }
.prize-value { color: #ee0a24; font-weight: bold; margin-top: 4px; }
.actions {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}
.actions .van-button { flex: 1; }
</style>
