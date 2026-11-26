<template>
  <div class="exchange-center">
    <van-nav-bar :title="t('exchangeCenter.title')" left-arrow @click-left="$router.back()" />

    <!-- 余额/积分卡片 -->
    <div class="balance-card">
      <div class="balance-left">
        <div class="label">{{ t('exchangeCenter.current_integral') }}</div>
        <div class="value">{{ balance.integral || 0 }}</div>
      </div>
      <div class="divider-v"></div>
      <div class="balance-right">
        <div class="label">{{ t('exchangeCenter.current_balance') }}</div>
        <div class="value">{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}</div>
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

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('exchangeCenter.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ t('exchangeCenter.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!goodsList.length" :description="t('exchangeCenter.empty_goods')" />

    <!-- 商品网格 -->
    <div v-else class="goods-grid">
      <div
        class="goods-card"
        v-for="goods in goodsList"
        :key="goods.id"
      >
        <div class="cover-wrap">
          <img
            :src="goods.goods_image || goods.cover || placeholder"
            class="goods-img"
          />
          <div class="stock-badge" :class="{ 'low': goods.stock <= 5 }">
            {{ t('exchangeCenter.stock_label') }} {{ goods.stock ?? 0 }}
          </div>
        </div>
        <div class="goods-info">
          <div class="goods-name ellipsis">{{ goods.goods_name || goods.name }}</div>
          <div class="goods-bottom">
            <div class="price-wrap">
              <span class="price" v-if="goods.exchange_type === 'integral'">
                {{ goods.integral || 0 }} {{ t('exchangeCenter.unit_integral') }}
              </span>
              <span class="price" v-else-if="goods.exchange_type === 'balance'">
                ¥{{ goods.balance || goods.price || 0 }}
              </span>
              <span class="price" v-else>
                ¥{{ goods.price || 0 }}
              </span>
            </div>
            <van-button
              size="mini"
              type="primary"
              round
              :disabled="goods.stock <= 0"
              @click="handleExchange(goods)"
            >
              {{ goods.stock > 0 ? t('exchangeCenter.exchange_now') : t('exchangeCenter.out_of_stock') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { showToast, showConfirmDialog, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const loading = ref(true)
const error = ref(false)
const goodsList = ref([])
const balance = ref({})
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const handleExchange = async (goods) => {
  try {
    await showConfirmDialog({
      title: t('exchangeCenter.confirm_title'),
      message: t('exchangeCenter.confirm_message_template', {
        name: goods.goods_name || goods.name,
        amount: goods.integral || goods.price || '',
        unit: goods.exchange_type === 'integral' ? t('exchangeCenter.unit_integral') : t('exchangeCenter.unit_balance')
      })
    })
  } catch {
    return
  }

  showLoadingToast({ message: t('exchangeCenter.exchanging'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/exchange/create', { goods_id: goods.id })
    if (res.code === 200) {
      showToast(t('exchangeCenter.exchange_success'))
      await loadData()
    } else {
      showToast(res.msg || t('exchangeCenter.exchange_failed'))
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    closeToast()
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const [exchangeRes, balanceRes] = await Promise.allSettled([
      api.get('/exchange/list'),
      api.get('/member/balance')
    ])
    if (exchangeRes.status === 'fulfilled') {
      goodsList.value = exchangeRes.value.data?.list || exchangeRes.value.data || []
      // 如果 exchange/list 返回为空，尝试 goods/list
      if (!goodsList.value.length) {
        try {
          const goodsRes = await api.get('/goods/list')
          goodsList.value = goodsRes.data?.list || goodsRes.data || []
        } catch (e) {
          // ignore
        }
      }
    }
    if (balanceRes.status === 'fulfilled') {
      balance.value = balanceRes.value.data || {}
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.exchange-center {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.balance-card {
  display: flex;
  align-items: center;
  margin: 12px;
  padding: 16px 20px;
  background: var(--brand-gradient);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-brand);
  color: var(--c-on-light);
}
.balance-left, .balance-right {
  flex: 1;
  text-align: center;
}
.divider-v {
  width: 1px;
  height: 36px;
  background: rgba(255, 255, 255, 0.3);
}
.label {
  font-size: var(--fs-xs);
}
.value {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  margin-top: 4px;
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

.goods-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  padding: 12px;
}
.goods-card {
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.goods-card:active { transform: scale(0.97); }
.cover-wrap { position: relative; }
.goods-img {
  width: 100%;
  height: 140px;
  object-fit: cover;
}
.stock-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 2px 8px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: var(--fs-xs);
  border-radius: var(--radius-full);
}
.stock-badge.low {
  background: var(--c-solid-danger);
}
.goods-info { padding: 8px 10px 10px; }
.goods-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 8px;
  min-height: 18px;
}
.goods-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.price {
  color: var(--brand-primary-text);
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
</style>
