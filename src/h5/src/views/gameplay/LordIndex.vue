<template>
  <div class="lord-index">
    <van-nav-bar :title="$t('lordIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 擂主信息卡片 -->
    <div class="lord-card" v-if="lordInfo">
      <div class="lord-header">
        <div class="lord-avatar">
          <van-icon name="gem-o" size="28" color="#fff" />
        </div>
        <div class="lord-info">
          <div class="lord-label">{{ $t('lordIndex.current_lord') }}</div>
          <div class="lord-name">{{ lordInfo.name || $t('lordIndex.empty_lord') }}</div>
        </div>
        <div class="lord-pool">
          <div class="pool-label">{{ $t('lordIndex.pool_label') }}</div>
          <div class="pool-value">{{ $formatCurrency(lordInfo.pool_value ?? 0, { divideBy100: false }) }}</div>
        </div>
      </div>
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('lordIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('lordIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!boxList.length" :description="$t('lordIndex.empty')" />

    <!-- 卡片网格 -->
    <div v-else class="box-grid">
      <div class="box-card" v-for="box in boxList" :key="box.id" @click="goDetail(box.id)">
        <div class="cover-wrap">
          <img :src="box.cover_image || placeholder" class="box-cover" />
          <!-- 谁是擂主标签 -->
          <div class="label-badge" v-if="box.label">
            <van-icon name="gem-o" size="12" color="#fff" />
            <span>{{ box.label }}</span>
          </div>
        </div>
        <div class="box-info">
          <button type="button" class="box-name ellipsis" @click.stop="goDetail(box.id)">{{ box.name }}</button>
          <div class="value-range">
            <span class="range-label">{{ $t('lordIndex.pool_value') }}</span>
            <span class="range-value">{{ box.value_range || '¥0 ~ ¥0' }}</span>
          </div>
          <div class="box-bottom">
            <span class="box-price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</span>
            <van-button size="mini" type="primary" round @click.stop="handleAcquire(box)">
              {{ $t('lordIndex.participate') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import api, { userFacingMsg } from '../../utils/api'

const { t } = useI18n()
const router = useRouter()
const boxList = ref([])
const lordInfo = ref(null)
const loading = ref(true)
const error = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/box/list', { params: { box_type: 5 } })
    boxList.value = res.data?.list || res.data || []
    // 擂主信息
    lordInfo.value = res.data?.lord_info || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

const handleAcquire = async (box) => {
  // 原版契约：/api/common/lord_acquire
  try {
    const { value: xiangNumber } = await showDialog({
      title: t('lordIndex.acquire_title'),
      message: t('lordIndex.acquire_message'),
      showCancelButton: true,
      confirmButtonText: t('lordIndex.confirm'),
      cancelButtonText: t('lordIndex.cancel'),
    }).catch(() => ({ value: null }))
    if (xiangNumber === null) return
    
    const xiang = Number(xiangNumber)
    if (!Number.isInteger(xiang) || xiang < 1) {
      showToast(t('lordIndex.invalid_xiang'))
      return
    }
    
    const res = await api.post('/common/lord_acquire', {
      box_id: box.id,
      xiang_number: xiang,
      request_id: `lord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    })
    
    if (res.code === 200) {
      showToast(t('lordIndex.acquire_success'))
      await loadData()
    } else {
      showToast(userFacingMsg(res.msg, 'lordIndex.acquire_fail'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

onMounted(loadData)
</script>

<style scoped>
.lord-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.lord-card {
  margin: 12px;
  padding: 16px;
  background: var(--brand-gradient-purple);
  border-radius: var(--radius-lg);
  box-shadow: 0 6px 20px rgba(135, 76, 255, 0.28);
  color: #fff;
}
.lord-header {
  display: flex;
  align-items: center;
  gap: 14px;
}
.lord-avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.lord-info { flex: 1; min-width: 0; }
.lord-label {
  font-size: var(--fs-xs);
  color: rgba(255, 255, 255, 0.8);
  margin-bottom: 2px;
}
.lord-name {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lord-pool { text-align: right; }
.pool-label {
  font-size: var(--fs-xs);
  color: rgba(255, 255, 255, 0.8);
  margin-bottom: 2px;
}
.pool-value {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: #FFE082;
}

.skeleton-wrap {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
}
.skeleton-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
}
.skeleton-img {
  width: 100%;
  height: 140px;
}
.skeleton-line {
  height: 14px;
  margin: 10px 12px 0;
}
.skeleton-line.short { width: 60%; margin-bottom: 12px; }

.box-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
}
.box-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.box-card:active { transform: scale(0.97); }
.cover-wrap { position: relative; }
.box-cover {
  width: 100%;
  height: 140px;
  object-fit: cover;
}
.label-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  background: var(--brand-gradient-purple);
  color: #fff;
  font-size: var(--fs-xs);
  border-radius: var(--radius-full);
}
.box-info { padding: 8px 10px 10px; }
.box-name {
  display: block;
  max-width: 100%;
  min-height: 44px;
  border: none;
  background: none;
  text-align: start;
  cursor: pointer;
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.value-range {
  display: flex;
  flex-direction: column;
  margin-bottom: 6px;
}
.range-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.range-value {
  font-size: var(--fs-sm);
  color: var(--brand-primary-text);
  font-weight: var(--fw-bold);
}
.box-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.box-price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
</style>
