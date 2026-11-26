<template>
  <div class="shop">
    <van-nav-bar :title="$t('Shop.title')" />
    <van-search v-model="keyword" :placeholder="$t('Shop.search_placeholder')" />
    <div class="goods-grid">
      <div class="goods-card" v-for="g in visibleGoods" :key="g.id" @click="goDetail(g.id)">
        <img :src="g.cover || placeholder" class="goods-img" />
        <div class="goods-name">{{ g.name }}</div>
        <!-- G-14：参考价 + 标注；估值缺来源（null）时不显示金额与标注 -->
        <div class="goods-price" v-if="g.msrp_mx != null">
          <span class="ref-label">{{ $t('shopWindow.ref_price') }}</span>
          <span class="ref-amount">{{ mxMoney(g.msrp_mx) }}</span>
        </div>
      </div>
    </div>
    <van-empty v-if="!loading && goodsList.length === 0" :description="$t('Shop.no_goods')" />
    <van-empty v-else-if="!loading && goodsList.length > 0 && visibleGoods.length === 0" :description="$t('shopWindow.empty')" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import api from '../utils/api'
import { debounce } from '../utils/debounce'

const router = useRouter()

// LOOP-K N04（G-10）：商店是奖品橱窗——只展示至少出现在一个在售盒子里的奖品，
// 显示市场参考价（msrp_mx，可溯源）并引导去开盒；不提供直接购买。
const goDetail = (id) => {
  router.push(`/pages/shop/goodsDetails?id=${id}`)
}

const keyword = ref('')
const loading = ref(true)
const goodsList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="150" height="150"%3E%3Crect fill="%23eee" width="150" height="150"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return goodsList.value
  return goodsList.value.filter((g) => String(g.name || '').toLowerCase().includes(kw))
})
const visibleGoods = computed(() => filtered.value.slice(0, 60))

const debouncedSearch = debounce(() => {}, 300)
watch(keyword, () => debouncedSearch())

const loadGoods = async () => {
  loading.value = true
  try {
    const res = await api.get('/goods/list', { params: { limit: 100 } })
    const all = res.data?.list || []
    // 并行反查「是否出现在至少一个在售盒子里」（G-10 口径：/api/goods/boxes/:id 已按在售盒过滤）
    const checks = await Promise.all(all.map((g) =>
      api.get(`/goods/boxes/${g.id}`).then((r) => (r.code === 200 ? g : null)).catch(() => null)
    ))
    goodsList.value = checks.filter(Boolean)
  } catch (e) {}
  finally { loading.value = false }
}

onMounted(loadGoods)
</script>

<style scoped>
.shop { min-height: 100vh; padding-bottom: 50px; background: var(--bg-page); }
.goods-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; padding: 10px; }
.goods-card { background: var(--bg-card-solid); border-radius: 10px; overflow: hidden; padding: 8px; }
.goods-img { width: 100%; height: 120px; object-fit: cover; border-radius: 8px; }
.goods-name { font-size: 14px; color: var(--text-primary); margin: 6px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.goods-price { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.ref-label { font-size: 11px; color: var(--text-secondary); }
.ref-amount { color: var(--brand-primary-text); font-weight: bold; }
</style>
