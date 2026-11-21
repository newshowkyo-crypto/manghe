<template>
  <div class="faq-index">
    <van-nav-bar :title="$t('FaqIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 搜索框 -->
    <div class="search-bar">
      <van-search
        v-model="keyword"
        :placeholder="$t('FaqIndex.search_placeholder')"
        shape="round"
        background="transparent"
        @search="onSearch"
        @clear="onClear"
      />
    </div>

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 5" :key="i">
        <div class="skeleton-line skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('FaqIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('FaqIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!filteredList.length" :description="keyword ? $t('FaqIndex.no_results') : $t('FaqIndex.no_questions')" />

    <!-- 问题列表 -->
    <div v-else class="scroll-container">
      <!-- 分类 Tab -->
      <van-tabs
        v-model:active="activeTab"
        sticky
        offset-top="46"
        @change="onTabChange"
      >
        <van-tab
          v-for="cat in categories"
          :key="cat.key"
          :title="cat.name"
          :name="cat.key"
        />
      </van-tabs>

      <van-collapse v-model="activeFaq" accordion class="faq-list">
        <van-collapse-item
          v-for="item in filteredList"
          :key="item.id"
          :title="item.question || item.title"
          :name="item.id"
        >
          <div class="faq-answer" v-html="sanitizeHtml(item.answer || item.content || $t('FaqIndex.no_answer'))"></div>
        </van-collapse-item>
      </van-collapse>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'
import { debounce } from '../../utils/debounce'
import { sanitizeHtml } from '../../utils/sanitize'

const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const keyword = ref('')
const activeTab = ref('all')
const activeFaq = ref('')
const faqList = ref([])

// 防抖搜索
const debouncedSearch = debounce(() => {
  activeFaq.value = ''
}, 300)

watch(keyword, () => {
  debouncedSearch()
})

const categories = computed(() => {
  const cats = [{ key: 'all', name: t('FaqIndex.all') }]
  const map = {}
  for (const item of faqList.value) {
    const cat = item.category || item.cat || 'other'
    if (!map[cat]) {
      map[cat] = true
      cats.push({ key: cat, name: categoryName(cat) })
    }
  }
  return cats
})

const categoryName = (key) => {
  const map = {
    account: t('FaqIndex.account'),
    recharge: t('FaqIndex.recharge'),
    lottery: t('FaqIndex.lottery'),
    withdraw: t('FaqIndex.withdraw'),
    other: t('FaqIndex.other')
  }
  return map[key] || key
}

const filteredList = computed(() => {
  let list = faqList.value
  if (activeTab.value !== 'all') {
    list = list.filter(item => (item.category || item.cat || 'other') === activeTab.value)
  }
  if (keyword.value.trim()) {
    const kw = keyword.value.trim().toLowerCase()
    list = list.filter(item => {
      const q = (item.question || item.title || '').toLowerCase()
      const a = (item.answer || item.content || '').toLowerCase()
      return q.includes(kw) || a.includes(kw)
    })
  }
  return list
})

const onTabChange = () => {
  activeFaq.value = ''
}

const onSearch = () => {
  activeFaq.value = ''
}

const onClear = () => {
  keyword.value = ''
  activeFaq.value = ''
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_news 返回新闻/FAQ 列表
    const res = await api.get('/common/get_news')
    const data = res.data || {}
    faqList.value = Array.isArray(data) ? data : (data.list || data.items || data.faqs || [])
    if (!Array.isArray(faqList.value)) {
      faqList.value = []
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
.faq-index {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.search-bar {
  padding: 8px 12px;
  background: var(--bg-card-solid);
}

.skeleton-wrap { padding: 12px; }
.skeleton-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
}
.skeleton-line {
  height: 16px;
  border-radius: var(--radius-xs);
}

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.faq-list {
  margin: 0 12px;
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.faq-answer {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
</style>
