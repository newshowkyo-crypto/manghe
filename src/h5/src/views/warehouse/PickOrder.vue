<!-- 原版页面路径: /pages/warehouse/pickOrder -->
<template>
  <div class="pick-order">
    <van-nav-bar :title="$t('pickOrder.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
      </div>
      <div class="skeleton-card">
        <div class="skeleton-block skeleton"></div>
      </div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('balanceIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('addressIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <div v-else class="order-content">
      <!-- 收货地址 -->
      <div class="address-card" @click="showAddressPicker = true">
        <van-icon name="location-o" size="20" color="var(--brand-primary-text)" />
        <div class="address-info" v-if="selectedAddress">
          <div class="address-user">
            {{ selectedAddress.name }} {{ selectedAddress.mobile }}
          </div>
          <div class="address-text">{{ selectedAddress.full_address }}</div>
        </div>
        <div class="address-info empty" v-else>
          <div class="address-text">{{ $t('pickOrder.select_address') }}</div>
        </div>
        <van-icon name="arrow" size="16" color="var(--text-placeholder)" />
      </div>

      <!-- 商品列表 -->
      <div class="goods-card">
        <div class="card-title">{{ $t('warehouse.pick_goods') }}</div>
        <div class="goods-list">
          <div class="goods-item" v-for="(item, index) in goodsList" :key="`${item.id}-${index}`">
            <img :src="item.image || placeholder" class="goods-img" />
            <div class="goods-info">
              <div class="goods-name ellipsis">{{ item.name }}</div>
              <div class="goods-count">x{{ item.count }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 备注 -->
      <div class="remark-card">
        <van-field
          v-model="remark"
          :label="$t('pickOrder.remark_label')"
          :placeholder="$t('pickOrder.remark_placeholder')"
          type="textarea"
          rows="2"
        />
      </div>

      <!-- 费用信息 -->
      <div class="fee-card">
        <div class="fee-row">
          <span>{{ $t('pickOrder.shipping_label') }}</span>
          <span v-if="shippingFee === 0">{{ $t('pickOrder.free_shipping') }}</span>
          <span v-else>{{ $formatCurrency(shippingFee, { divideBy100: false }) }}</span>
        </div>
        <div class="fee-row total">
          <span>{{ $t('pickOrder.total_label') }}</span>
          <span class="total-price">{{ $formatCurrency(totalAmount, { divideBy100: false }) }}</span>
        </div>
      </div>

      <!-- 提交按钮 -->
      <div class="submit-btn">
        <van-button type="primary" round block @click="handleSubmit">
          {{ $t('pickOrder.pickup_submit') }}
        </van-button>
      </div>
    </div>

    <!-- 地址选择 -->
    <van-popup v-model:show="showAddressPicker" round position="bottom" :style="{ height: '60%' }">
      <div class="popup-content">
        <div class="popup-title">{{ $t('pickOrder.select_address') }}</div>
        <div class="address-list">
          <div
            class="address-option"
            v-for="addr in addressList"
            :key="addr.id"
            :class="{ active: selectedAddress?.id === addr.id }"
            @click="selectAddress(addr)"
          >
            <div class="addr-name">{{ addr.name }} {{ addr.mobile }}</div>
            <div class="addr-text">{{ addr.full_address }}</div>
            <van-icon v-if="selectedAddress?.id === addr.id" name="checked" color="var(--brand-primary-text)" />
          </div>
          <van-empty v-if="!addressList.length" :description="$t('confirmOrder.no_address')" />
        </div>
      </div>
    </van-popup>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../utils/originalApi'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const loading = ref(true)
const error = ref(false)
const goodsList = ref([])
const addressList = ref([])
const selectedAddress = ref(null)
const showAddressPicker = ref(false)
const remark = ref('')
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const shippingFee = computed(() => {
  return 0
})

const totalAmount = computed(() => {
  // R26-P1-01: 返回数值而非字符串，避免下游 toFixed 类型错误
  return Number(shippingFee.value) || 0
})

const prizeId = computed(() => Number(route.query.prize_id))

const addressView = (addr) => ({
  ...addr,
  name: addr.consignee || addr.name || '',
  mobile: addr.mobile || '',
  full_address: [addr.province, addr.city, addr.district, addr.detail]
    .filter(Boolean)
    .join(' '),
})

const selectAddress = (addr) => {
  selectedAddress.value = addr
  showAddressPicker.value = false
}

const handleSubmit = async () => {
  if (!selectedAddress.value) {
    showToast(t('warehouse.select_address_required'))
    return
  }
  if (!prizeId.value) {
    showToast(t('warehouse.prize_missing'))
    return
  }
  try {
    await originalApi.post('/order/apply_deliver', {
      prize_id: prizeId.value,
      address_id: selectedAddress.value.id,
    })
    showToast(t('warehouse.pick_order_submitted'))
    router.replace('/pages/tabbar/warehouse/index')
  } catch (e) {
    // handled by interceptor
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [addressRes, prizeRes] = await Promise.all([
      originalApi.get('/member/my_address'),
      originalApi.get('/order/get_prize_detail', { params: { prize_id: prizeId.value } }),
    ])
    const addresses = Array.isArray(addressRes) ? addressRes : (addressRes?.list || [])
    addressList.value = addresses.map(addressView)
    if (addressList.value.length > 0) {
      selectedAddress.value = addressList.value[0]
    }
    const prize = prizeRes?.data || prizeRes
    if (!prize) {
      error.value = true
      return
    }
    goodsList.value = [{
      id: prize.goods_id,
      name: prize.goods_name || prize.prize_name || '',
      image: prize.goods_image || prize.image || '',
      count: 1,
    }]
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

// 直接调用 loadData，避免 onMounted 在构建后丢失
loadData()
</script>

<style scoped>
.pick-order {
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
.skeleton-block {
  height: 80px;
  border-radius: var(--radius-md);
}

.order-content { padding: 12px; }

.address-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.address-info { flex: 1; min-width: 0; }
.address-info.empty .address-text {
  color: var(--text-placeholder);
}
.address-user {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.address-text {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.5;
}

.goods-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.card-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.goods-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--divider);
}
.goods-item:last-child { border-bottom: none; }
.goods-img {
  width: 60px;
  height: 60px;
  border-radius: var(--radius-sm);
  object-fit: cover;
}
.goods-info { flex: 1; min-width: 0; }
.goods-name {
  font-size: var(--fs-sm);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.goods-count {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.remark-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}

.fee-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.fee-row {
  display: flex;
  justify-content: space-between;
  padding: 8px 0;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
.fee-row.total {
  border-top: 1px solid var(--divider);
  padding-top: 12px;
  margin-top: 4px;
  color: var(--text-primary);
  font-weight: var(--fw-bold);
}
.total-price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
}

.submit-btn {
  padding: 16px 0;
}

.popup-content {
  padding: 20px;
}
.popup-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 16px;
  text-align: center;
}
.address-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 8px;
  background: var(--bg-muted);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  transition: all 0.2s;
}
.address-option.active {
  border-color: var(--brand-primary-text);
  background: rgba(238, 10, 36, 0.05);
}
.addr-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 4px;
}
.addr-text {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  flex: 1;
}
</style>
