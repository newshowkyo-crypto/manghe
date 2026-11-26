<template>
  <div class="task-center">
    <van-nav-bar :title="t('taskCenter.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-card" v-for="i in 4" :key="i">
        <div class="skeleton-line skeleton"></div>
        <div class="skeleton-line short skeleton"></div>
        <div class="skeleton-progress skeleton"></div>
      </div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="t('taskCenter.load_failed')">
        <van-button type="primary" round @click="loadData">{{ t('taskCenter.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!taskList.length" :description="t('taskCenter.empty')" />

    <!-- 任务内容 -->
    <div v-else class="task-content">
      <!-- 任务分类 Tab -->
      <van-tabs v-model:active="activeTab" sticky @change="onTabChange">
        <van-tab
          v-for="cat in categories"
          :key="cat.key"
          :title="t(cat.nameKey)"
          :name="cat.key"
        />
      </van-tabs>

      <!-- 任务统计 -->
      <div class="task-stats">
        <div class="stat-item">
          <div class="stat-value">{{ completedCount }}</div>
          <div class="stat-label">{{ t('taskCenter.completed') }}</div>
        </div>
        <div class="stat-item">
          <div class="stat-value">{{ taskList.length }}</div>
          <div class="stat-label">{{ t('taskCenter.all_tasks') }}</div>
        </div>
        <div class="stat-item">
          <div class="stat-value text-brand">{{ totalReward }}</div>
          <div class="stat-label">{{ t('taskCenter.total_reward') }}</div>
        </div>
      </div>

      <!-- 任务列表 -->
      <div class="task-list">
        <div
          class="task-card"
          v-for="task in filteredTasks"
          :key="task.id"
        >
          <div class="task-header">
            <div class="task-title-wrap">
              <van-icon :name="task.icon || 'flag-o'" size="18" color="var(--brand-primary-text)" />
              <span class="task-name ellipsis">{{ task.name }}</span>
            </div>
            <van-tag
              :type="statusType(task.status)"
              size="small"
            >
              {{ statusText(task.status) }}
            </van-tag>
          </div>

          <div class="task-desc">{{ task.desc || t('taskCenter.task_default_desc') }}</div>

          <!-- 进度条 -->
          <div class="progress-wrap">
            <van-progress
              :percentage="getProgress(task)"
              :show-pivot="false"
              color="var(--brand-primary-text)"
              track-color="var(--bg-muted)"
              stroke-width="6"
            />
            <span class="progress-text">
              {{ task.progress ?? 0 }}/{{ task.target ?? 1 }}
            </span>
          </div>

          <div class="task-footer">
            <div class="task-reward">
              <van-icon name="gift-o" size="13" color="var(--brand-primary-text)" />
              <span>{{ t('taskCenter.reward_label') }}: {{ task.reward_desc || (task.reward || 0) }}</span>
            </div>
            <van-button
              v-if="task.status === 'can_receive'"
              size="mini"
              type="primary"
              round
              @click="receiveTask(task)"
            >
              {{ t('taskCenter.receive') }}
            </van-button>
            <van-button
              v-else-if="task.status === 'in_progress'"
              size="mini"
              plain
              type="primary"
              round
              @click="goTask(task)"
            >
              {{ t('taskCenter.go_complete') }}
            </van-button>
            <van-button
              v-else-if="task.status === 'completed'"
              size="mini"
              type="success"
              round
              disabled
            >
              {{ t('taskCenter.completed_label') }}
            </van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showLoadingToast, closeToast } from 'vant'
import api from '../../utils/api'
import { useI18n } from 'vue-i18n'

// $t 是模板全局属性，脚本段不可直接用（此前脚本内直接调用为未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const router = useRouter()
const loading = ref(true)
const error = ref(false)
const taskList = ref([])
const activeTab = ref('daily')

const categories = ref([
  { key: 'daily', nameKey: 'taskCenter.category_daily' },
  { key: 'newbie', nameKey: 'taskCenter.category_newbie' },
  { key: 'growth', nameKey: 'taskCenter.category_growth' }
])

const filteredTasks = computed(() => {
  return taskList.value.filter(t => t.category === activeTab.value)
})

const completedCount = computed(() => {
  return taskList.value.filter(t => t.status === 'completed' || t.status === 'can_receive').length
})

const totalReward = computed(() => {
  return taskList.value
    .filter(t => t.status === 'completed' || t.status === 'can_receive')
    .reduce((sum, t) => sum + (t.reward || 0), 0)
})

const getProgress = (task) => {
  const target = task.target || 1
  return Math.min(Math.round(((task.progress || 0) / target) * 100), 100)
}

const statusType = (status) => {
  const map = {
    'in_progress': 'warning',
    'can_receive': 'success',
    'completed': 'default',
    'locked': 'default'
  }
  return map[status] || 'default'
}

const statusText = (status) => {
  const map = {
    'in_progress': 'taskCenter.status_in_progress',
    'can_receive': 'taskCenter.status_can_receive',
    'completed': 'taskCenter.status_completed',
    'locked': 'taskCenter.status_locked'
  }
  return map[status] ? t(map[status]) : status
}

const onTabChange = () => {
  // Tab 切换时无需额外请求，通过 computed 过滤
}

const goTask = (task) => {
  if (task.link) {
    router.push(task.link)
  }
}

const receiveTask = async (task) => {
  showLoadingToast({ message: t('taskCenter.receiving'), forbidClick: true, duration: 0 })
  try {
    const res = await api.post('/task/receive', { task_id: task.id })
    if (res.code === 200) {
      showToast(t('taskCenter.receive_success'))
      await loadData()
    } else {
      showToast(res.msg || t('taskCenter.receive_failed'))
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
    const res = await api.get('/task/center')
    const data = res.data || {}
    taskList.value = data.list || data.tasks || data || []
    // 如果返回数据有分类信息，更新 categories
    if (data.categories) {
      categories.value = data.categories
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
.task-center {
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
.skeleton-progress {
  height: 8px;
  border-radius: var(--radius-full);
  margin-top: 12px;
}

.task-stats {
  display: flex;
  justify-content: space-around;
  padding: 16px;
  margin: 12px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.stat-item {
  text-align: center;
}
.stat-value {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.stat-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  margin-top: 4px;
}

.task-list { padding: 0 12px; }
.task-card {
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.task-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.task-title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.task-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.task-desc {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.progress-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.progress-text {
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  min-width: 50px;
  text-align: right;
}

.task-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 10px;
  border-top: 1px solid var(--divider);
}
.task-reward {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
}
</style>
