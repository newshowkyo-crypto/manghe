<template>
  <div class="shop">
    <van-nav-bar :title="$t('Shop.title')" />
    <van-search v-model="keyword" :placeholder="$t('Shop.search_placeholder')">
      <!-- 只读屏可见的标签：此前输入框只有占位符，没有无障碍名称 -->
      <template #label><span class="sr-only">{{ $t('Shop.search_placeholder') }}</span></template>
    </van-search>
    <div v-if="loading" class="goods-grid" aria-hidden="true">
      <div v-for="i in 6" :key="i" class="goods-card">
        <div class="goods-img skeleton"></div>
        <div class="skeleton sk-name"></div>
      </div>
    </div>
    <div v-else class="goods-grid">
      <button type="button" class="goods-card pressable" v-for="(g, i) in visibleGoods" :key="g.id" @click="goDetail(g.id)">
        <PrizeImage :src="g.cover || g.cover_image" :name="g.name" class="goods-img" :eager="i < 6" :fetchpriority="i < 6 ? 'high' : 'low'" />
        <span class="goods-name">{{ g.name }}</span>
        <!-- G-14：参考价 + 标注；估值缺来源（null）时不显示金额与标注 -->
        <span class="goods-price" v-if="g.msrp_mx != null">
          <span class="ref-label">{{ $t('shopWindow.ref_price') }}</span>
          <span class="ref-amount">{{ mxMoney(g.msrp_mx) }}</span>
        </span>
      </button>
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
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return goodsList.value
  return goodsList.value.filter((g) => String(g.name || '').toLowerCase().includes(kw))
})
const visibleGoods = computed(() => filtered.value.slice(0, 60))

// 批量在售查询是“可选加速”：直接用 fetch，不走 api 实例——旧后端没有这个接口时，接口封装会弹错误提示并打日志，
// 而这里只需要静默回退。路径与 api 实例的缺省前缀一致；拿不到（非 2xx / 格式不符 / 没有网络 API）就返回 null
const onSaleBatch = (ids) => {
  try {
    if (typeof fetch !== 'function') return Promise.resolve(null)
    return fetch('/api/goods/on_sale?ids=' + ids.map(String).join(','))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && j.code === 200 && j.data && Array.isArray(j.data.on_sale) ? j.data.on_sale.map(String) : null))
      .catch(() => null)
  } catch (e) { return Promise.resolve(null) }
}

const debouncedSearch = debounce(() => {}, 300)
watch(keyword, () => debouncedSearch())

const loadGoods = async () => {
  loading.value = true
  try {
    // U13：后端单页上限 100——分页拉全量再按「出现在在售盒子」过滤（G-10 口径不变）
    // 分页并行拉取：原来逐页串行，5 页就是 5 个往返。第一波同时拉第 1–6 页（覆盖 600 个奖品）；
    // 第 6 页仍是满页说明目录更大，再同时拉第 7–10 页（上限不变：最多 1000 个）
    const fetchPage = (p) => api.get('/goods/list', { params: { limit: 100, page: p } })
    const pages = (await Promise.all([1, 2, 3, 4, 5, 6].map(fetchPage))).map((res) => res.data?.list || [])
    if (pages[5].length === 100) {
      const more = await Promise.all([7, 8, 9, 10].map(fetchPage))
      pages.push(...more.map((res) => res.data?.list || []))
    }
    // 按 id 去重：各页同时请求，期间如有增删，同一条记录可能落在两页
    const all = []
    const seen = new Set()
    for (const g of pages.flat()) {
      if (seen.has(g.id)) continue
      seen.add(g.id)
      all.push(g)
    }
    // 过滤「是否出现在至少一个在售盒子里」（G-10 口径：/api/goods/boxes/:id 已按在售盒过滤）
    // 先用批量接口：每 500 个奖品 1 次请求（此前是逐个反查，500 个奖品 = 500 次请求）
    const onSale = new Set()
    const pending = []
    for (let i = 0; i < all.length; i += 500) {
      const chunk = all.slice(i, i + 500)
      const hit = await onSaleBatch(chunk.map((g) => g.id))
      // 批量接口不可用（如旧后端没有这个接口）：这一批回退到逐个反查，行为与此前一致
      if (hit) hit.forEach((id) => onSale.add(id))
      else pending.push(...chunk)
    }
    const checks = await Promise.all(pending.map((g) =>
      api.get(`/goods/boxes/${g.id}`).then((r) => (r.code === 200 ? g : null)).catch(() => null)
    ))
    checks.filter(Boolean).forEach((g) => onSale.add(String(g.id)))
    goodsList.value = all.filter((g) => onSale.has(String(g.id)))
  } catch (e) {}
  finally { loading.value = false }
}

onMounted(loadGoods)
</script>

<style scoped>
.shop { min-height: 100vh; background: var(--bg-subtle); }
.shop :deep(.van-search) { padding: 8px 16px 14px; }
.shop :deep(.van-search__content) { border-radius: 12px; }
.sk-name { margin: 12px; width: 70%; height: 16px; }
.goods-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding: 16px; }
.goods-card {
  display: flex;
  flex-direction: column;
  background: var(--bg-card-solid);
  border: 1px solid var(--border-color);
  color: inherit;
  font: inherit;
  text-align: start;
  border-radius: 14px;
  overflow: hidden;
  padding-bottom: 12px;
  cursor: pointer;
}
.goods-img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.goods-img.prize-illustration { object-fit: contain; padding: 14%; }
.goods-name { font-size: 14px; font-weight: 600; line-height: 1.4; margin: 10px 12px 0; overflow-wrap: anywhere; }
.sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.shop :deep(.van-search__label) { padding: 0; }
.goods-price { margin: 6px 12px 0; display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.ref-label { font-size: 11px; color: var(--text-secondary); }
.ref-amount { color: var(--brand-primary-text); font-weight: bold; }
</style>
