<template>
  <div class="yfs-change">
    <van-nav-bar :title="$t('YfsChangeBox.title')" left-arrow @click-left="$router.back()" />

    <!-- 当前盲盒信息 -->
    <div class="current-box" v-if="currentBox">
      <img :src="currentBox.cover_image || placeholder" class="current-cover" />
      <div class="current-info">
        <div class="current-name ellipsis">{{ currentBox.name }}</div>
        <div class="current-meta">
          <span class="price">{{ $formatCurrency(currentBox.price, { divideBy100: false }) }}</span>
          <van-tag type="primary" size="mini">{{ $t('YfsList.title') }}</van-tag>
        </div>
      </div>
    </div>
    <van-skeleton v-else :row="2" style="padding: 16px" />

    <!-- 选择箱号 -->
    <div class="section-title">
      <span>{{ $t('YfsChangeBox.select_xiang_title') }}</span>
      <span class="tip">{{ $t('YfsChangeBox.select_tip') }}</span>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-list">
      <div class="skeleton-row" v-for="i in 5" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-text">
          <div class="skeleton-line skeleton"></div>
          <div class="skeleton-line short skeleton"></div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('YfsChangeBox.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('YfsChangeBox.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!xiangList.length" :description="$t('YfsChangeBox.empty')" />

    <!-- 箱号列表 -->
    <div v-else class="xiang-list">
      <div
        class="xiang-item" role="button" tabindex="0" @keydown.enter.self.prevent="$event.currentTarget.click()" @keydown.space.self.prevent="$event.currentTarget.click()" :aria-pressed="selectedXiang === x"
        :class="{ active: selectedXiang === x }"
        v-for="x in xiangList"
        :key="x"
        @click="selectedXiang = x"
      >
        <div class="xiang-no">{{ $t('YfsChangeBox.xiang_no', { no: x }) }}</div>
        <div class="check-icon">
          <van-icon v-if="selectedXiang === x" name="success" color="var(--brand-primary-text)" size="20" />
        </div>
      </div>
    </div>

    <!-- 底部操作栏 -->
    <div class="action-bar">
      <div class="selected-info" v-if="selectedXiang">
        <span class="label">{{ $t('YfsChangeBox.selected_label') }}</span>
        <span class="name">{{ $t('YfsChangeBox.xiang_no', { no: selectedXiang }) }}</span>
      </div>
      <div class="selected-info placeholder-text" v-else>
        {{ $t('YfsChangeBox.select_placeholder') }}
      </div>
      <van-button
        type="primary"
        round
        block
        :disabled="!selectedXiang || submitting"
        :loading="submitting"
        @click="handleConfirm"
      >
        {{ $t('YfsChangeBox.confirm_exchange') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const currentBox = ref(null)
const xiangList = ref([])
const selectedXiang = ref(null)
const loading = ref(true)
const error = ref(false)
const submitting = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

// The cached original changeBox chunk makes no API call: it is a pure box-number
// (xiang) selection screen whose result is handed back to the previous page.
// Restoring that behaviour means no order/exchange request and no prize swap.
const RESULT_KEY = 'v6-yfs-change-box-result'

const levelColor = (level) => {
  const map = { SSR: 'danger', SR: 'warning', R: 'primary', N: 'default' }
  return map[level] || 'default'
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const boxId = route.query.box_id || route.query.blind_box_id
    if (!boxId) {
      error.value = true
      return
    }
    const detailRes = await api.get(`/box/detail/${boxId}`)
    currentBox.value = detailRes.data
    // The box detail carries the available xiang (box-number) list for yfs.
    const raw = detailRes.data?.xiang_list ?? detailRes.data?.xiang_numbers ?? detailRes.data?.boxes ?? []
    xiangList.value = (Array.isArray(raw) ? raw : []).map((x) =>
      typeof x === 'object' && x !== null ? (x.xiang_number ?? x.no ?? x.id) : x
    ).filter((x) => x !== undefined && x !== null && x !== '')
    if (!xiangList.value.length) {
      // Fall back to the current xiang carried by the entry page.
      const current = route.query.current_xiang
      if (current !== undefined && current !== null && current !== '') xiangList.value = [current]
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const handleConfirm = () => {
  if (!selectedXiang.value) return
  // Hand the chosen xiang back to the previous page; no backend exchange call.
  sessionStorage.setItem(RESULT_KEY, JSON.stringify({
    box_id: currentBox.value?.id ?? route.query.box_id,
    xiang_number: selectedXiang.value,
    changed_at: Date.now()
  }))
  showToast(t('YfsChangeBox.exchange_success'))
  router.back()
}

onMounted(loadData)
</script>

<style scoped>
.yfs-change {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.current-box {
  display: flex;
  align-items: center;
  margin: 12px;
  padding: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.current-cover {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-md);
  object-fit: cover;
  margin-right: 12px;
  flex-shrink: 0;
}
.current-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.current-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}
.current-meta .price {
  color: var(--brand-primary-text);
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
}

.section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px 8px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.section-title .tip {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  font-weight: var(--fw-regular);
}

.skeleton-list { padding: 0 12px; }
.skeleton-row {
  display: flex;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.skeleton-row .skeleton-img {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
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

.xiang-list { padding: 0 12px; }
.xiang-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 12px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  border: 2px solid transparent;
  transition: border-color 0.2s;
}
.xiang-item.active {
  border-color: var(--brand-primary);
  background: var(--brand-primary-light);
}
.xiang-no {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.check-icon {
  width: 24px;
  flex-shrink: 0;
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
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  min-width: 0;
}
.selected-info .name {
  color: var(--text-primary);
  font-weight: var(--fw-medium);
}
.selected-info.placeholder-text {
  color: var(--text-placeholder);
}
.action-bar .van-button { flex-shrink: 0; min-width: 120px; }
</style>
