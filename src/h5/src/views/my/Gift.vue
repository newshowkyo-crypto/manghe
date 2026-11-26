<!-- 原版页面路径: /pages/my/gift/index -->
<template>
  <div class="gift-page">
    <van-nav-bar :title="$t('Gift.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-img skeleton"></div>
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('Gift.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('Gift.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!giftList.length" :description="$t('Gift.empty')" />

    <div v-else class="gift-list">
      <div class="gift-card" v-for="item in giftList" :key="item.id">
        <div class="gift-img-wrap">
          <img :src="item.image || placeholder" class="gift-img" />
          <div class="gift-badge" v-if="item.is_new">
            <van-icon name="gift-o" size="12" color="var(--c-on-light)" />
          </div>
        </div>
        <div class="gift-info">
          <div class="gift-name ellipsis">{{ item.name }}</div>
          <div class="gift-desc">{{ item.desc }}</div>
          <div class="gift-meta">
            <span class="gift-count">x{{ item.count || 1 }}</span>
            <van-button size="mini" type="primary" round @click="useGift(item)">
              {{ $t('Gift.use') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const giftList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const useGift = (item) => {
  showToast(t('Gift.use_tip', { name: item.name }))
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await originalApi.get('/common/get_front_buttons', {
      params: { scene: 'gift_action' }
    })
    giftList.value = res?.data?.list || res?.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.gift-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  margin-bottom: 10px;
}
.skeleton-img {
  width: 100%;
  height: 120px;
}
.skeleton-line {
  height: 14px;
  margin: 10px 12px 0;
}
.skeleton-line.short { width: 60%; margin-bottom: 12px; }

.gift-list { padding: 0 12px; }
.gift-card {
  display: flex;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.gift-img-wrap {
  position: relative;
  flex-shrink: 0;
}
.gift-img {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-md);
  object-fit: cover;
  margin-right: 12px;
}
.gift-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  background: var(--brand-primary);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.gift-info { flex: 1; min-width: 0; }
.gift-name {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.gift-desc {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  margin-bottom: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gift-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.gift-count {
  font-size: var(--fs-sm);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
</style>
