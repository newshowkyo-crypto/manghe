<template>
  <div class="rules-index">
    <van-nav-bar :title="$t('RulesIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-block skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('RulesIndex.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('RulesIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!categories.length" :description="$t('RulesIndex.empty')" />

    <!-- 规则列表 -->
    <div v-else class="scroll-container">
      <van-collapse v-model="activeNames" accordion>
        <van-collapse-item
          v-for="cat in categories"
          :key="cat.key || cat.id"
          :title="cat.name || cat.title"
          :name="cat.key || cat.id"
        >
          <div class="rule-content" v-html="sanitizeHtml(cat.content || cat.body || cat.description || $t('RulesIndex.no_content'))"></div>
          <div
            class="rule-sub-list"
            v-if="cat.children?.length"
          >
            <div
              class="rule-sub-item"
              v-for="sub in cat.children"
              :key="sub.id || sub.key"
              @click="goRuleDetail(sub)"
            >
              <span class="rule-sub-title">{{ sub.name || sub.title }}</span>
              <van-icon name="arrow" size="14" color="var(--text-placeholder)" />
            </div>
          </div>
        </van-collapse-item>
      </van-collapse>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import api from '../../utils/api'
import { sanitizeHtml } from '../../utils/sanitize'

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const categories = ref([])
const activeNames = ref('')

const goRuleDetail = (sub) => {
  if (sub.link) {
    router.push(sub.link)
  } else if (sub.id) {
    router.push(`/info/protocol/${sub.id}`)
  }
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_agreement 返回规则列表
    const res = await api.get('/common/get_agreement')
    const data = res.data || {}
    const list = data.list || data.categories || data.items || data || []
    if (Array.isArray(list)) {
      categories.value = list
    } else {
      categories.value = []
    }
    // 默认展开第一个
    if (categories.value.length) {
      activeNames.value = categories.value[0].key || categories.value[0].id || ''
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
.rules-index {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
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
  margin-bottom: 10px;
  border-radius: var(--radius-xs);
}
.skeleton-block {
  height: 80px;
  border-radius: var(--radius-md);
}

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 12px;
}

.rule-content {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
.rule-content :deep(p) { margin: 0 0 10px; }
.rule-content :deep(ul),
.rule-content :deep(ol) {
  padding-left: 20px;
  margin: 0 0 10px;
}
.rule-content :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-sm);
}

.rule-sub-list {
  margin-top: 8px;
  border-top: 1px solid var(--divider);
  padding-top: 4px;
}
.rule-sub-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.rule-sub-item:last-child { border-bottom: none; }
.rule-sub-title {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}
</style>
