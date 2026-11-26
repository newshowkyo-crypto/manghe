<template>
  <div class="shop">
    <van-nav-bar :title="$t('Shop.title')" />
    <van-search v-model="keyword" :placeholder="$t('Shop.search_placeholder')" />
    <van-tabs v-model:active="activeTab" @change="loadGoods">
      <van-tab :title="$t('Shop.all')" />
      <van-tab v-for="c in translatedCategories" :key="c.id" :title="c.translatedName" />
    </van-tabs>
    <div class="goods-grid">
      <div class="goods-card" v-for="g in goodsList" :key="g.id" @click="goDetail(g.id)">
        <img :src="g.cover || placeholder" class="goods-img" />
        <div class="goods-name">{{ g.name }}</div>
        <div class="goods-price">{{ $formatCurrency(g.price, { divideBy100: false }) }}</div>
      </div>
    </div>
    <van-empty v-if="goodsList.length === 0" :description="$t('Shop.no_goods')" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import api from '../utils/api'
import { debounce } from '../utils/debounce'

// 直接加载翻译文件，确保获取最新版本
const localeModules = import.meta.glob('../locales/*.json', { eager: true, import: 'default' })

const router = useRouter()
const { t, locale } = useI18n()

const goDetail = (id) => {
  router.push(`/pages/shop/goodsDetails?id=${id}`)
}

const keyword = ref('')
const activeTab = ref(0)
const categories = ref([])
const goodsList = ref([])
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="150" height="150"%3E%3Crect fill="%23eee" width="150" height="150"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="12" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

// 获取分类名称的翻译
const getCategoryName = (name) => {
  // 从 localStorage 直接读取 locale
  const currentLocale = localStorage.getItem('v6_locale') || 'zh-CN'
  
  // 如果当前是中文 locale，直接返回原名称
  if (currentLocale === 'zh-CN' || currentLocale === 'zh-TW') {
    return name
  }
  
  // 直接从 localeModules 获取翻译
  const messages = localeModules[`../locales/${currentLocale}.json`]
  const categories = messages?.Shop?.categories
  const translated = categories?.[name]
  
  // 如果翻译不存在，返回原名称
  if (!translated) {
    return name
  }
  
  return translated
}

// 翻译后的分类列表
const translatedCategories = computed(() => {
  return categories.value.map(c => ({
    ...c,
    translatedName: getCategoryName(c.name)
  }))
})

// 防抖搜索
const debouncedSearch = debounce(() => {
  loadGoods()
}, 300)

watch(keyword, () => {
  debouncedSearch()
})

const loadCategories = async () => {
  try {
    const res = await api.get('/goods/categories')
    categories.value = res.data?.list || []
  } catch (e) {}
}

const loadGoods = async () => {
  try {
    const params = { limit: 20 }
    if (activeTab.value > 0) {
      params.category_id = categories.value[activeTab.value - 1]?.id
    }
    if (keyword.value) {
      params.keyword = keyword.value
    }
    const res = await api.get('/goods/list', { params })
    goodsList.value = res.data?.list || []
  } catch (e) {}
}

onMounted(async () => {
  await loadCategories()
  await loadGoods()
})
</script>

<style scoped>
.shop { min-height: 100vh; padding-bottom: 50px; background: var(--bg-page); }
.goods-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; padding: 10px; }
.goods-card { background: var(--bg-card-solid); border-radius: 10px; overflow: hidden; padding: 8px; }
.goods-img { width: 100%; height: 120px; object-fit: cover; border-radius: 8px; }
.goods-name { font-size: 14px; color: var(--text-primary); margin: 6px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.goods-price { color: var(--danger); font-weight: bold; }
</style>
