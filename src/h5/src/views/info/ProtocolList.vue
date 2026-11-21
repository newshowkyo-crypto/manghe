<template>
  <div class="protocol-list">
    <van-nav-bar :title="$t('ProtocolList.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 5" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('ProtocolList.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ProtocolList.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!list.length" :description="$t('ProtocolList.empty')" />

    <!-- 协议列表 -->
    <div v-else class="list-wrap">
      <div
        class="protocol-card"
        v-for="item in list"
        :key="item.id"
        @click="goDetail(item)"
      >
        <div class="protocol-info">
          <div class="protocol-title ellipsis">{{ item.title || item.name }}</div>
          <div class="protocol-time">
            <van-icon name="clock-o" size="13" />
            <span>{{ formatTime(item.updated_at || item.update_time) }}</span>
          </div>
        </div>
        <van-icon name="arrow" size="16" color="var(--text-placeholder)" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../../utils/api'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const list = ref([])

const formatTime = (ts) => {
  if (!ts) return ''
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const goDetail = (item) => {
  router.push(`/info/protocol/${item.id}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_agreement 返回协议列表
    const res = await api.get('/common/get_agreement')
    const data = res.data || {}
    list.value = data.list || data.items || data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.protocol-list {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.list-wrap { padding: 12px; }
.protocol-card {
  display: flex;
  align-items: center;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.protocol-card:active { transform: scale(0.98); }
.protocol-info {
  flex: 1;
  min-width: 0;
}
.protocol-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.protocol-time {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
</style>
