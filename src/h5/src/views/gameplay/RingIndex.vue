<template>
  <div class="ring-index">
    <van-nav-bar :title="$t('ringIndex.title')" left-arrow @click-left="$router.back()" />

    <!-- 擂台规则说明 -->
    <div class="rule-card">
      <div class="rule-title">
        <van-icon name="medal-o" size="16" color="var(--brand-primary-text)" />
        <span>{{ $t('ringIndex.rule_title') }}</span>
      </div>
      <ul class="rule-list">
        <li>{{ $t('ringIndex.rule_1') }}</li>
        <li>{{ $t('ringIndex.rule_2') }}</li>
        <li>{{ $t('ringIndex.rule_3') }}</li>
        <li>{{ $t('ringIndex.rule_4') }}</li>
      </ul>
    </div>

    <!-- 擂台对战信息 -->
    <div class="battle-card" v-if="battleInfo">
      <div class="battle-header">
        <span class="battle-title">{{ $t('ringIndex.battle_title') }}</span>
        <span class="battle-status" :class="battleInfo.is_open ? 'open' : 'closed'">
          {{ battleInfo.is_open ? $t('ringIndex.status_ongoing') : $t('ringIndex.status_ended') }}
        </span>
      </div>
      <div class="battle-users">
        <div class="battle-user">
          <van-icon name="gem-o" size="20" color="var(--brand-primary-text)" />
          <div class="user-name">{{ battleInfo.lord_name || $t('ringIndex.empty_lord') }}</div>
          <div class="user-tag">{{ $t('ringIndex.lord') }}</div>
        </div>
        <div class="vs-icon">VS</div>
        <div class="battle-user">
          <van-icon name="fire-o" size="20" color="var(--danger)" />
          <div class="user-name">{{ battleInfo.challenger_name || $t('ringIndex.waiting_challenge') }}</div>
          <div class="user-tag">{{ $t('ringIndex.challenger') }}</div>
        </div>
      </div>
      <div class="battle-record" v-if="battleInfo.record_count">
        {{ $t('ringIndex.battle_count', { count: battleInfo.record_count }) }}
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

    <!-- 错误 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('ringIndex.load_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('ringIndex.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 空状态 -->
    <van-empty v-else-if="!boxList.length" :description="$t('ringIndex.empty')" />

    <!-- 擂台赏卡片 -->
    <div v-else class="box-list">
      <div class="ring-card" v-for="box in boxList" :key="box.id" @click="goDetail(box.id)">
        <div class="ring-left">
          <img :src="box.cover_image || placeholder" class="box-cover" />
        </div>
        <div class="ring-right">
          <button type="button" class="box-name ellipsis" @click.stop="goDetail(box.id)">{{ box.name }}</button>
          <div class="pk-badge" v-if="box.pk_integer">
            <span class="pk-label">PK</span>
            <span class="pk-value">{{ box.pk_integer }}</span>
          </div>
          <div class="box-meta">
            <span class="price">{{ $formatCurrency(box.price, { divideBy100: false }) }}</span>
            <span class="stock">{{ $t('ringIndex.stock_remain', { count: box.remain_count ?? 0 }) }}</span>
          </div>
          <van-button size="small" type="primary" round @click.stop="handleChallenge(box)">
            {{ $t('ringIndex.challenge_ring') }}
          </van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import api, { userFacingMsg } from '../../utils/api'

const { t } = useI18n()
const router = useRouter()
const boxList = ref([])
const battleInfo = ref(null)
const loading = ref(true)
const error = ref(false)
const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200"%3E%3Crect fill="%23eee" width="200" height="200"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    const res = await api.get('/box/list', { params: { box_type: 3, a_type: 1 } })
    boxList.value = res.data?.list || res.data || []
    battleInfo.value = res.data?.battle_info || null
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

const goDetail = (id) => {
  router.push(`/box/${id}`)
}

const handleChallenge = async (box) => {
  // 原版契约：/api/common/ring_challenge
  try {
    const { value: pkValue } = await showDialog({
      title: t('ringIndex.challenge_title'),
      message: t('ringIndex.challenge_message'),
      showCancelButton: true,
      confirmButtonText: t('ringIndex.confirm'),
      cancelButtonText: t('ringIndex.cancel'),
    }).catch(() => ({ value: null }))
    if (pkValue === null) return
    
    const pk = Number(pkValue)
    if (!Number.isFinite(pk) || pk <= 0) {
      showToast(t('ringIndex.invalid_pk'))
      return
    }
    
    const res = await api.post('/common/ring_challenge', {
      box_id: box.id,
      pk_value: pk,
      request_id: `ring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    })
    
    if (res.code === 200) {
      showToast(t('ringIndex.challenge_success'))
      await loadData()
    } else {
      showToast(userFacingMsg(res.msg, 'ringIndex.challenge_fail'))
    }
  } catch (e) {
    // handled by interceptor
  }
}

onMounted(loadData)
</script>

<style scoped>
.ring-index {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.rule-card {
  margin: 12px;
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
.rule-list {
  margin: 0;
  padding-left: 16px;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  line-height: 1.8;
}

.battle-card {
  margin: 0 12px 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.battle-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.battle-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}
.battle-status {
  font-size: var(--fs-xs);
  padding: 2px 8px;
  border-radius: var(--radius-full);
}
.battle-status.open {
  background: var(--success-light);
  color: var(--success);
}
.battle-status.closed {
  background: var(--bg-subtle);
  color: var(--text-placeholder);
}
.battle-users {
  display: flex;
  align-items: center;
  justify-content: space-around;
  margin-bottom: 10px;
}
.battle-user {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.user-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.user-tag {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  padding: 1px 6px;
  background: var(--bg-muted);
  border-radius: var(--radius-xs);
}
.vs-icon {
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  color: var(--brand-primary-text);
  font-style: italic;
}
.battle-record {
  text-align: center;
  font-size: var(--fs-xs);
  color: var(--text-secondary);
  padding-top: 8px;
  border-top: 1px solid var(--divider);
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
  height: 120px;
}
.skeleton-line {
  height: 14px;
  margin: 10px 12px 0;
}
.skeleton-line.short { width: 60%; margin-bottom: 12px; }

.box-list { padding: 0 12px; }
.ring-card {
  display: flex;
  align-items: center;
  padding: 12px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.ring-card:active { transform: scale(0.98); }
.ring-left { flex-shrink: 0; }
.box-cover {
  width: 100px;
  height: 100px;
  border-radius: var(--radius-md);
  object-fit: cover;
  margin-right: 12px;
}
.ring-right { flex: 1; min-width: 0; }
.box-name {
  display: block;
  max-width: 100%;
  min-height: 44px;
  border: none;
  background: none;
  text-align: start;
  cursor: pointer;
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 6px;
}
.pk-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  background: var(--danger-light);
  border-radius: var(--radius-xs);
  margin-bottom: 6px;
}
.pk-label {
  font-size: var(--fs-xs);
  color: var(--danger);
  font-weight: var(--fw-bold);
}
.pk-value {
  font-size: var(--fs-md);
  color: var(--danger);
  font-weight: var(--fw-bold);
}
.box-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.box-meta .price {
  color: var(--brand-primary-text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
}
.box-meta .stock {
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}
</style>
