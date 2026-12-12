<!-- 原版页面路径: /pages/shop/goodsDetails — LOOP-K N04（G-10/G-14）：奖品橱窗详情，只引导去开盒 -->
<template>
  <div class="goods-details">
    <van-nav-bar :title="$t('goodsDetails.title')" left-arrow @click-left="$router.back()" />

    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
    </div>

    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('commonPage.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('commonPage.reload') }}</van-button>
      </van-empty>
    </div>

    <van-empty v-else-if="!goodsInfo" :description="$t('confirmOrder.goods_not_exist')" />

    <div v-else class="goods-detail">
      <div class="goods-image-wrap">
        <PrizeImage class="goods-image" :src="goodsInfo.cover || goodsInfo.image || goodsInfo.cover_image" :name="goodsInfo.name" eager fetchpriority="high" />
        <p v-if="!goodsInfo.cover && !goodsInfo.image && !goodsInfo.cover_image" class="caption">{{ $t('shopWindow.illustration') }}</p>
      </div>

      <div class="goods-info-card">
        <div class="goods-name">{{ goodsInfo.name }}</div>
        <!-- G-14：参考价标注；估值为 null（无来源）时不显示金额与标注 -->
        <div class="ref-price" v-if="goodsInfo.msrp_mx != null">
          <span class="ref-label">{{ $t('shopWindow.ref_price') }}</span>
          <span class="ref-amount">{{ mxMoney(goodsInfo.msrp_mx) }}</span>
        </div>
      </div>

      <div class="boxes-card">
        <div class="card-title">{{ $t('shopWindow.in_boxes') }}</div>
        <van-empty v-if="!boxes.length" :description="$t('shopWindow.empty')" />
        <div class="box-row" v-for="bx in boxes" :key="bx.box_id">
          <div class="box-info">
            <div class="box-name">{{ bx.box_name }}</div>
            <div class="box-odds">
              {{ $t('shopWindow.odds_label') }}: {{ oddsPercent(bx.odds_bps) }}
              <template v-if="bx.value_cents != null"> · {{ $t('shopWindow.ref_price') }} {{ mxMoney(bx.value_cents) }}</template>
            </div>
          </div>
          <van-button size="small" type="primary" round @click="openBox(bx.box_id)">
            {{ $t('shopWindow.open_box') }}
          </van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref(false)
const goodsInfo = ref(null)
const boxes = ref([])
// 概率 bps → 百分比（G-10：告诉用户该奖品出现在哪些盒子、概率各是多少）
const oddsPercent = (bps) => `${(Number(bps || 0) / 100).toFixed(2)}%`

const openBox = (boxId) => {
  router.push(`/box/${boxId}`)
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const id = route.query.id || route.query.goods_id
    if (!id) {
      error.value = true
      return
    }
    // 游客可访问：两个都是公开接口（0 个 401）
    const detail = await api.get(`/goods/detail/${id}`)
    goodsInfo.value = (detail && detail.data) || null
    const bx = await api.get(`/goods/boxes/${id}`)
    boxes.value = (bx && bx.data && bx.data.boxes) || []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.goods-details {
  min-height: 100vh;
  background: var(--bg-subtle);
  padding-bottom: 40px;
}

.skeleton-wrap { padding: 12px; }
.skeleton-img {
  width: 100%;
  height: 300px;
  border-radius: var(--radius-lg);
  margin-bottom: 12px;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }

.caption { text-align: center; color: var(--text-secondary); font-size: 13px; padding-bottom: 16px; }
.goods-image-wrap {
  width: 100%;
  background: var(--bg-card-solid);
}
.goods-image {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
}
.goods-image.prize-illustration { height: clamp(160px, 32vh, 260px); padding: 24px; object-fit: contain; }

.goods-info-card {
  padding: 16px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.goods-name {
  font-size: 20px;
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.ref-price { display: flex; align-items: baseline; gap: 8px; }
.ref-label { font-size: var(--fs-xs); color: var(--text-secondary); }
.ref-amount { font-size: var(--fs-xl); font-weight: var(--fw-bold); color: var(--brand-primary-text); }

.boxes-card {
  padding: 16px;
  margin: 0 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.card-title {
  font-size: 16px;
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 12px;
}
.box-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.box-row:last-child { border-bottom: none; }
.box-info { flex: 1; min-width: 0; }
.box-name { font-size: var(--fs-md); color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.box-odds { font-size: 13px; color: var(--text-secondary); margin-top: 2px; }
</style>
