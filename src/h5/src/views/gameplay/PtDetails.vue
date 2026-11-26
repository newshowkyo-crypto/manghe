<template>
  <div class="pt-detail">
    <van-nav-bar :title="$t('ptDetails.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-img skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-row" v-for="i in 3" :key="i">
        <div class="skeleton-img-sm skeleton"></div>
        <div class="skeleton-text">
          <div class="skeleton-line skeleton"></div>
        </div>
      </div>
    </div>

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('ptDetails.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ptDetails.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 详情内容 -->
    <template v-else-if="box">
      <!-- 封面 -->
      <div class="cover-section">
        <img :src="box.cover_image || placeholder" class="cover-img" />
        <div class="cover-info">
          <h2 class="box-name">{{ box.name }}</h2>
          <div class="box-price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</div>
          <div class="level-tag" v-if="box.tower_level">
            {{ $t('ptDetails.level_template', { level: box.tower_level }) }}
          </div>
        </div>
      </div>

      <!-- 爬塔规则 -->
      <div class="rule-card">
        <div class="rule-title">
          <van-icon name="description" size="16" color="var(--brand-primary-text)" />
          <span>{{ $t('ptDetails.rule_title') }}</span>
        </div>
        <div class="rule-content">
          <div class="rule-item">
            <span class="rule-label">{{ $t('ptDetails.mode_label') }}</span>
            <span class="rule-value">{{ towerRule.mode || $t('ptDetails.mode_default') }}</span>
          </div>
          <div class="rule-item">
            <span class="rule-label">{{ $t('ptDetails.pass_rate_label') }}</span>
            <span class="rule-value">{{ box.pass_rate ?? '--' }}%</span>
          </div>
          <div class="rule-item">
            <span class="rule-label">{{ $t('ptDetails.guarantee_label') }}</span>
            <span class="rule-value">{{ $t('ptDetails.times_unit', { count: box.guarantee_count ?? '--' }) }}</span>
          </div>
          <div class="rule-item" v-if="towerRule.mode_desc">
            <span class="rule-value desc">{{ towerRule.mode_desc }}</span>
          </div>
        </div>
      </div>

      <!-- 奖品池 -->
      <div class="prize-section">
        <div class="section-title">{{ $t('ptDetails.prize_pool_title') }}</div>
        <div class="prize-list">
          <div class="prize-item" v-for="g in prizeList" :key="g.id">
            <img :src="g.goods_image || placeholder" class="prize-img" />
            <div class="prize-info">
              <div class="prize-name ellipsis">{{ g.goods_name }}</div>
              <div class="prize-meta">
                <van-tag :type="levelColor(g.goods_level)" size="mini">
                  {{ g.goods_level || 'N' }}
                </van-tag>
                <span class="prize-rate">{{ $t('ptDetails.rate_template', { rate: g.rate ?? '--' }) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部操作栏 -->
      <div class="action-bar">
        <div class="price-info">
          <div class="price-label">{{ $t('ptDetails.challenge_price') }}</div>
          <div class="price-value">{{ $formatCurrency(box.price, { divideBy100: false }) }}</div>
        </div>
        <van-button
          type="primary"
          round
          block
          :loading="submitting"
          :disabled="submitting"
          @click="handleChallenge"
        >
          {{ $t('ptDetails.challenge_btn') }}
        </van-button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import api, { userFacingMsg } from '../../utils/api'
import {useI18n} from 'vue-i18n'
const {t:$t}=useI18n()

const route = useRoute()
const router = useRouter()

const box = ref(null)
const prizeList = ref([])
const towerRule = ref({})
const towerLevels = ref([])
const towerProgress = ref(null)
const maxLevel = ref(0)
const loading = ref(true)
const error = ref(false)
const submitting = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const levelColor = (level) => {
  const map = { SSR: 'danger', SR: 'warning', R: 'primary', N: 'default' }
  return map[level] || 'default'
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // R15-P0-02: 使用专用爬塔配置接口，而不是普通盲盒详情
    const res = await api.get(`/common/pata_config?blind_box_id=${route.params.id}`)
    box.value = res.data?.box || res.data || null
    prizeList.value = res.data?.levels?.map(l => ({
      id: l.id,
      goods_name: l.name || l.desc_text || `Level ${l.level_no}`,
      goods_image: l.cover_image || placeholder,
      goods_level: l.level_no,
      rate: l.prob_up,
    })) || []
    towerRule.value = res.data?.config || {}
    towerLevels.value = res.data?.levels || []
    towerProgress.value = res.data?.progress || null
    maxLevel.value = res.data?.max_level || 0
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const handleChallenge = async () => {
  submitting.value = true
  try {
    // R15-P0-02: 使用专用爬塔挑战接口
    const res = await api.post('/common/tower_challenge', {
      box_id: Number(route.params.id)
    })
    if (res.code === 200) {
      showToast($t('ptDetails.challenge_success'))
      // 更新本地进度
      towerProgress.value = {
        current_level: res.data.to_level,
        best_level: res.data.best_level,
        challenge_count: res.data.challenge_count,
        consecutive_up: res.data.consecutive_up,
        consecutive_down: res.data.consecutive_down,
        last_result: res.data.result,
      }
      // 如果有奖励，显示奖励信息
      if (res.data.rewards?.length) {
        const rewardNames = res.data.rewards.map(r => r.goods_name).join(', ')
        showToast(`${$t('ptDetails.challenge_success')}: ${rewardNames}`)
      }
    } else {
      showToast(userFacingMsg(res.msg, 'ptDetails.challenge_fail'))
    }
  } catch (e) {
    // 拦截器已处理
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.pt-detail {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.skeleton-wrap { padding: 16px; }
.skeleton-img {
  width: 100%;
  height: 180px;
  border-radius: var(--radius-lg);
  margin-bottom: 12px;
}
.skeleton-img-sm {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  margin-right: 12px;
  flex-shrink: 0;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
.skeleton-row {
  display: flex;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--divider);
}
.skeleton-text { flex: 1; }

.cover-section {
  position: relative;
  margin-bottom: 12px;
}
.cover-img {
  width: 100%;
  height: 200px;
  object-fit: cover;
}
.cover-info {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 20px 16px 14px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));
  color: #fff;
}
.box-name {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin: 0 0 4px;
}
.box-price {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: #FFE082;
  display: inline-block;
  margin-right: 8px;
}
.level-tag {
  display: inline-block;
  padding: 2px 10px;
  background: var(--brand-primary);
  color: var(--c-on-light);
  font-size: var(--fs-xs);
  border-radius: var(--radius-full);
}

.rule-card {
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.rule-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.rule-item {
  display: flex;
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  margin-bottom: 6px;
}
.rule-label {
  color: var(--text-placeholder);
  min-width: 80px;
}
.rule-value { color: var(--text-primary); }
.rule-value.desc { line-height: 1.6; }

.prize-section {
  margin: 0 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.section-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.prize-list { display: flex; flex-direction: column; gap: 8px; }
.prize-item {
  display: flex;
  align-items: center;
  padding: 8px;
  background: var(--bg-subtle);
  border-radius: var(--radius-md);
}
.prize-img {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  margin-right: 12px;
  flex-shrink: 0;
}
.prize-info { flex: 1; min-width: 0; }
.prize-name {
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.prize-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}
.prize-rate {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.action-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}
.price-info { flex-shrink: 0; }
.price-label {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
.price-value {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
}
.action-bar .van-button { flex: 1; }
</style>
