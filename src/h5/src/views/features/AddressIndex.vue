<template>
  <div class="address-index">
    <van-nav-bar :title="t('addressIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('addressIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!addressList.length" :description="t('addressIndex.empty')">
      <van-button type="primary" round @click="goAdd">{{ t('addressIndex.add_address') }}</van-button>
    </van-empty>

    <!-- 地址列表 -->
    <div v-else class="address-list">
      <div
        class="address-card"
        v-for="addr in addressList"
        :key="addr.id"
      >
        <div class="address-info">
          <div class="address-user">
            <span class="name">{{ addr.name }}</span>
            <span class="phone">{{ addr.mobile || addr.phone }}</span>
            <van-tag
              v-if="addr.is_default"
              type="primary"
              size="small"
              color="var(--c-solid-warning)"
          >
          {{ t('addressIndex.default_tag') }}
        </van-tag>
          </div>
          <div class="address-detail">
            {{ addr.province }}{{ addr.city }}{{ addr.district }}{{ addr.detail || addr.address }}
          </div>
        </div>
        <div class="address-actions">
          <van-button
            size="mini"
            plain
            icon="edit"
            @click="goEdit(addr)"
          >
            {{ t('addressIndex.edit') }}
          </van-button>
          <van-button
            size="mini"
            plain
            icon="delete-o"
            type="danger"
            @click="handleDelete(addr)"
          >
            {{ t('addressIndex.delete') }}
          </van-button>
        </div>
      </div>
    </div>

    <!-- 底部新增按钮 -->
    <div class="bottom-bar">
      <van-button
        type="primary"
        block
        round
        icon="plus"
        @click="goAdd"
      >
        {{ t('addressIndex.add_address') }}
      </van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showConfirmDialog } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const addressList = ref([])

const goAdd = () => {
  router.push('/address-edit')
}

const goEdit = (addr) => {
  router.push(`/address-edit?id=${addr.id}`)
}

const handleDelete = async (addr) => {
  try {
    await showConfirmDialog({
      title: t('addressIndex.delete_title'),
      message: t('addressIndex.delete_confirm_template', { name: addr.name })
    })
  } catch {
    return
  }
  try {
    const res = await api.delete(`/address/delete/${addr.id}`)
    if (res.code === 200) {
      showToast(t('addressIndex.delete_success'))
      await loadData()
    } else {
      showToast(res.msg || t('addressIndex.delete_failed'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/address/list')
    addressList.value = res.data?.list || res.data || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.address-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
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

.address-list { padding: 0 12px; }
.address-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.address-info {
  margin-bottom: 10px;
}
.address-user {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.name {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.phone {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.address-detail {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  line-height: 1.5;
}
.address-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding-top: 10px;
  border-top: 1px solid var(--divider);
}

.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
}
</style>
