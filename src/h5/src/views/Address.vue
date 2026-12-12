<template>
  <div class="address-page">
    <van-nav-bar :title="$t('addressPage.title')" left-arrow @click-left="$router.back()">
      <template #right>
        <button class="nav-add-btn" :aria-label="$t('addressPage.add') || 'Añadir'" @click="goAdd"><van-icon name="add-o" size="18" /></button>
      </template>
    </van-nav-bar>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 3" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!addressList.length" :description="$t('addressPage.empty')">
      <van-button type="primary" round @click="goAdd">{{ $t('addressPage.add_first') }}</van-button>
    </van-empty>

    <!-- 地址列表 -->
    <div v-else class="address-list">
      <div class="address-card" v-for="addr in addressList" :key="addr.id">
        <div class="address-info">
          <div class="address-header">
            <span class="name">{{ addr.name || addr.consignee }}</span>
            <span class="phone">{{ addr.mobile || addr.phone }}</span>
            <van-tag v-if="addr.is_default" type="primary" size="small">{{ $t('addressPage.default_tag') }}</van-tag>
          </div>
          <div class="address-detail">
            {{ addr.province }} · {{ addr.city }} · {{ addr.district }} · {{ addr.detail || addr.address }} · {{ addr.postcode }}
          </div>
        </div>
        <div class="address-actions">
          <van-button size="small" plain @click="goEdit(addr)">{{ $t('addressPage.edit') }}</van-button>
          <van-button size="small" plain type="danger" @click="handleDelete(addr)">{{ $t('addressPage.delete') }}</van-button>
        </div>
      </div>
    </div>

    <!-- 添加按钮 -->
    <div class="bottom-bar" v-if="addressList.length">
      <van-button type="primary" block round @click="goAdd">{{ $t('addressPage.add') }}</van-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast, showConfirmDialog } from 'vant'
import api, { userFacingMsg } from '../utils/api'

const { t } = useI18n()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const addressList = ref([])

const goAdd = () => {
  router.push('/address/edit') // L63 修复：表单路由是 /address/edit/:id?（push '/address' 是列表自身——新增按钮回到原页打不开表单）
}

const goEdit = (addr) => {
  router.push(`/address/edit/${addr.id}`)
}

const handleDelete = async (addr) => {
  try {
    await showConfirmDialog({
      title: t('addressPage.delete_title'),
      message: t('addressPage.delete_confirm')
    })
  } catch {
    return
  }
  try {
    // 原版契约：/api/member/delete_address
    const res = await api.post('/member/delete_address', { id: addr.id })
    if (res.code === 200 || res.code === 1) {
      showToast(t('addressPage.delete_success'))
      await loadData()
    } else {
      showToast(userFacingMsg(res.msg, 'addressPage.delete_fail'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/member/my_address
    const res = await api.get('/member/my_address')
    const data = res.data || {}
    addressList.value = Array.isArray(data) ? data : (data.list || data.items || [])
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.nav-add-btn { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: none; border: none; padding: 0; color: inherit; cursor: pointer; }
.address-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 16px;
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 16px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 60%; }

.address-list {
  padding: 12px;
}

.address-card {
  padding: 16px;
  margin-bottom: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.address-info {
  overflow-wrap: anywhere;
  margin-bottom: 12px;
}

.address-header {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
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
  color: var(--text-regular);
  line-height: 1.5;
}

.address-actions {
  flex-wrap: wrap;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 12px;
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
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
}
</style>
