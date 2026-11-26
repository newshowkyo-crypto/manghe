<template>
  <div class="message-index">
    <van-nav-bar :title="t('messageIndex.title')" left-arrow @click-left="$router.back()">
      <template #right>
        <van-icon name="clear" size="18" @click="handleClearAll" />
      </template>
    </van-nav-bar>

    <!-- 消息分类 Tab -->
    <van-tabs v-model:active="activeTab" sticky @change="onTabChange">
      <van-tab
        v-for="tab in tabs"
        :key="tab.key"
        :title="tab.name"
        :name="tab.key"
      />
    </van-tabs>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 5" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('messageIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ t('messageIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!messageList.length" :description="t('messageIndex.empty')" />

    <!-- 消息列表 -->
    <div v-else class="message-list">
      <div
        class="message-item"
        :class="{ 'unread': !isRead(msg) }"
        v-for="msg in messageList"
        :key="msg.id"
        @click="handleRead(msg)"
      >
        <div class="message-left">
          <div class="message-icon-wrap">
            <van-icon
              :name="categoryIcon(msg.category)"
              size="22"
              :color="categoryColor(msg.category)"
            />
            <div v-if="!isRead(msg)" class="unread-dot"></div>
          </div>
          <div class="message-content">
            <div class="message-title ellipsis">{{ msg.title }}</div>
            <div class="message-summary ellipsis">{{ msg.summary || msg.content }}</div>
            <div class="message-time">{{ msg.created_at || msg.time }}</div>
          </div>
        </div>
        <van-icon name="cross" size="16" color="var(--text-secondary)" @click.stop="handleDelete(msg)" />
      </div>
    </div>

    <!-- 全部已读按钮 -->
    <div v-if="hasUnread && messageList.length" class="read-all-bar">
      <van-button size="small" type="primary" plain round @click="handleReadAll">
        {{ t('messageIndex.read_all') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const activeTab = ref('all')
const messageList = ref([])
const readIds = ref(new Set())

const tabs = computed(() => [
  { key: 'all', name: t('messageIndex.tab_all') },
  { key: 'system', name: t('messageIndex.tab_system') },
  { key: 'activity', name: t('messageIndex.tab_activity') },
  { key: 'order', name: t('messageIndex.tab_order') }
])

const hasUnread = computed(() => {
  return messageList.value.some(msg => !isRead(msg))
})

const onTabChange = () => {
  loadData()
}

const isRead = (msg) => {
  return readIds.value.has(msg.id) || msg.is_read || msg.status === 'read'
}

const categoryIcon = (category) => {
  const map = {
    system: 'bullhorn',
    activity: 'gift-o',
    order: 'orders-o'
  }
  return map[category] || 'envelop-o'
}

const categoryColor = (category) => {
  const map = {
    system: 'var(--info)',
    activity: 'var(--brand-primary-text)',
    order: 'var(--success)'
  }
  return map[category] || 'var(--text-placeholder)'
}

const handleRead = (msg) => {
  if (!isRead(msg)) {
    readIds.value.add(msg.id)
    // 标记已读
    api.post('/member/message/read', { id: msg.id }).catch(() => {})
  }
}

const handleReadAll = async () => {
  messageList.value.forEach(msg => {
    readIds.value.add(msg.id)
  })
  try {
    await api.post('/member/message/read_all', { category: activeTab.value })
    showToast(t('messageIndex.read_all_success'))
  } catch (e) {
    // ignore
  }
}

const handleDelete = async (msg) => {
  try {
    await showConfirmDialog({
      title: t('messageIndex.delete_title'),
      message: t('messageIndex.delete_confirm')
    })
  } catch {
    return
  }
  try {
    const res = await api.delete(`/member/message/delete/${msg.id}`)
    if (res.code === 200) {
      showToast(t('messageIndex.delete_success'))
      messageList.value = messageList.value.filter(m => m.id !== msg.id)
    } else {
      showToast(res.msg || t('messageIndex.delete_failed'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

const handleClearAll = async () => {
  try {
    await showConfirmDialog({
      title: t('messageIndex.clear_title'),
      message: t('messageIndex.clear_confirm')
    })
  } catch {
    return
  }
  try {
    const res = await api.post('/member/message/clear_all', { category: activeTab.value })
    if (res.code === 200) {
      showToast(t('messageIndex.clear_success'))
      messageList.value = []
    } else {
      showToast(res.msg || t('messageIndex.operation_failed'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const params = {}
    if (activeTab.value !== 'all') {
      params.category = activeTab.value
    }
    const res = await api.get('/member/message/list', { params })
    messageList.value = res.data?.list || res.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.message-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 60px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
}
.skeleton-line {
  height: 14px;
  margin-bottom: 6px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.message-list { padding: 0 12px; }
.message-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  margin-bottom: 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
}
.message-item.unread {
  background: var(--brand-primary-light);
}
.message-left {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex: 1;
  min-width: 0;
}
.message-icon-wrap {
  position: relative;
  flex-shrink: 0;
}
.unread-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
  border: 1.5px solid #fff;
}
.message-content { flex: 1; min-width: 0; }
.message-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.message-item.unread .message-title {
  font-weight: var(--fw-bold);
}
.message-summary {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  margin-bottom: 4px;
}
.message-time {
  font-size: var(--fs-2xs);
  color: var(--text-placeholder);
}

.read-all-bar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
}
</style>
