<template>
  <div class="welfare-choose">
    <van-nav-bar :title="t('welfareChooseGift.title')" left-arrow @click-left="$router.back()" />

    <!-- 搜索 -->
    <div class="search-bar">
      <van-search
        v-model="keyword"
        :placeholder="t('welfareChooseGift.search_placeholder')"
        shape="round"
        background="var(--bg-card-solid)"
        @update:model-value="onSearch"
      />
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-item" v-for="i in 9" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('welfareChooseGift.load_failed')">
        <van-button type="primary" round @click="loadData">{{ t('welfareChooseGift.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!giftList.length" :description="t('welfareChooseGift.empty')" />

    <!-- 礼物选择网格 -->
    <div v-else class="gift-grid">
      <div
        class="gift-item" role="button" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" :aria-pressed="isSelected(g)"
        :class="{ active: isSelected(g) }"
        v-for="g in giftList"
        :key="g.id"
        @click="toggleSelect(g)"
      >
        <img :src="g.goods_image || placeholder" class="gift-img" alt="" />
        <div class="gift-info">
          <div class="gift-name ellipsis">{{ g.goods_name }}</div>
          <div class="gift-meta">
            <van-tag :type="levelColor(g.goods_level)" size="mini">
              {{ levelLabel(g.goods_level) || 'N' }}
            </van-tag>
            <span class="gift-price">{{ $formatCurrency(g.prize_value, { divideBy100: false }) }}</span>
          </div>
        </div>
        <div class="select-icon">
          <van-icon v-if="isSelected(g)" name="success" color="var(--brand-primary-text)" size="20" />
          <van-icon v-else name="circle" color="var(--text-secondary)" size="20" />
        </div>
      </div>
    </div>
    <van-button v-if="more && !loading" block @click="loadData(false)">{{ t('common.load_more') }}</van-button>

    <!-- 底部操作栏 -->
    <div class="action-bar">
      <div class="selected-info">
        <span class="label">{{ t('welfareChooseGift.selected_count', { count: selectedList.length }) }}</span>
        <span class="total-price">{{ t('welfareChooseGift.total_label') }} {{ $formatCurrency(totalPrice, { divideBy100: false }) }}</span>
      </div>
      <van-button
        type="primary"
        round
        :disabled="!selectedList.length"
        :loading="submitting"
        @click="handleConfirm"
      >
        {{ t('welfareChooseGift.confirm_btn') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import api from '../../utils/api'
import {useI18n} from 'vue-i18n'
import {selectionKey,selectedPrizeIds} from '../../utils/welfareDraft'
import { levelLabel } from '../../utils/labels' // C5：奖品等级内部值 → 本地化标签
const {t}=useI18n()

const route = useRoute()
const router = useRouter()

const giftList = ref([])
const selectedList = ref([])
const page = ref(1), more = ref(false)
const keyword = ref('')
const loading = ref(true)
const error = ref(false)
const submitting = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const totalPrice = computed(() => {
  return selectedList.value.reduce((sum, g) => sum + (g.prize_value / 100), 0).toFixed(2)
})

const levelColor = (level) => {
  const map = { SSR: 'danger', SR: 'warning', R: 'primary', N: 'default' }
  return map[level] || 'default'
}

const isSelected = (g) => {
  return selectedList.value.some(item => item.id === g.id)
}

const toggleSelect = (g) => {
  const idx = selectedList.value.findIndex(item => item.id === g.id)
  if (idx >= 0) {
    selectedList.value.splice(idx, 1)
  } else {
    if(selectedList.value.length>=10){showToast(t('welfare.max_gifts_limit'));return}
    selectedList.value.push(g)
  }
}

const onSearch = (val) => {
  loadData(true)
}

const loadData = async (reset = true) => {
  loading.value = true
  error.value = false
  try {
    const current = reset ? 1 : page.value
    const res = await api.get('/welfare_room/eligible_gifts', { params: { keyword: keyword.value, page:current, limit:20 } })
    if(res.code!==200)throw Error('Gift list failed')
    giftList.value = reset ? res.data.list : [...giftList.value,...res.data.list]
    for(const gift of res.data.list)if(selectedPrizeIds().includes(gift.id) && !isSelected(gift))selectedList.value.push(gift)
    page.value=current+1;more.value=current*20<res.data.total
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const handleConfirm = async () => {
  if (!selectedList.value.length) {
    showToast(t('welfareChooseGift.select_gift_tip'))
    return
  }
  submitting.value = true
  try {
    sessionStorage.setItem(selectionKey,JSON.stringify(selectedList.value.map(g=>g.id)))
    router.back()
  } finally {
    submitting.value = false
  }
}

onMounted(()=>loadData(true))
</script>

<style scoped>
.welfare-choose {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.search-bar {
  position: sticky;
  top: 0;
  z-index: 10;
}

.skeleton-wrap {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 12px;
}
.skeleton-item {
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.skeleton-img {
  width: 100%;
  height: 100px;
}
.skeleton-line {
  height: 12px;
  margin: 8px 10px;
  border-radius: var(--radius-xs);
}

.gift-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 12px;
}
.gift-item {
  position: relative;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-card);
  border: 2px solid transparent;
  transition: border-color 0.2s;
}
.gift-item.active {
  border-color: var(--brand-primary);
}
.gift-img {
  width: 100%;
  height: 100px;
  object-fit: cover;
}
.gift-info { padding: 6px 8px 8px; }
.gift-name {
  font-size: var(--fs-xs);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.gift-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.gift-price {
  font-size: var(--fs-xs);
  color: var(--brand-primary-text);
  font-weight: var(--fw-bold);
}
.select-icon {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--bg-card-solid);
  display: flex;
  align-items: center;
  justify-content: center;
}

.action-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}
.selected-info {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.selected-info .label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.selected-info .total-price {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.action-bar .van-button { flex-shrink: 0; min-width: 120px; }
</style>
