<template>
  <div class="warehouse">
    <van-nav-bar :title="$t('Warehouse.title')" />
    
    <van-tabs v-model:active="activeTab">
      <!-- {{ $t('Warehouse.tab_in_stock') }} -->
      <van-tab :title="$t('Warehouse.tab_in_stock')">
        <!-- 游客：以登录引导替代空仓库提示（登录后的各分支保持不变） -->
        <van-empty v-if="!userStore.isLoggedIn" :description="$t('common.login_to_view')">
          <template #image><van-icon name="bag-o" class="guest-symbol" aria-hidden="true" /></template>
          <van-button type="primary" round @click="$router.push('/login')">{{ $t('login.title') }}</van-button>
        </van-empty>
        <div v-else-if="loading" class="loading-state">
          <van-loading size="24" />
        </div>
        
        <div v-else class="prize-list">
          <div class="prize-item" v-for="p in prizes" :key="p.id">
            <PrizeImage :src="p.goods_image" :name="p.goods_name" class="prize-img" />
            <div class="prize-info">
              <div class="prize-name">{{ p.goods_name }}</div>
              <van-tag :type="levelColor(p.goods_level)">{{ levelLabel(p.goods_level) || 'N' }}</van-tag>
              <div class="prize-value">{{ $t('Warehouse.value_label') }} {{ $formatCurrency(p.prize_value, { divideBy100: false }) }}</div>
              <div class="prize-status" :class="statusClass(p.status)">
                {{ statusText(p.status) }}
              </div>
            </div>
            <div class="prize-actions">
              <!-- MX 三键（K03）：p.mx 有元数据时走新流程 -->
              <template v-if="p.mx && p.status === 0">
                <van-button size="small" type="success" plain @click="openMx('recycle', p)">{{ $t('wh.recycle_btn') }}</van-button>
                <van-button v-if="p.mx.fulfill_type === 'digital'" size="small" type="primary" plain @click="openMx('redeem', p)">{{ $t('wh.redeem_btn') }}</van-button>
                <van-button v-else size="small" type="warning" plain @click="openMx('ship', p)">{{ $t('wh.ship_btn') }}</van-button>
                <van-button size="small" plain @click="$router.push('/upgrade?prize_id=' + p.id)">Mejorar</van-button>
              </template>

            </div>
          </div>
          
          <van-empty v-if="prizes.length === 0" :description="$t('Warehouse.warehouse_empty')" />
          
          <!-- {{ $t('common.load_more') }} -->
          <div v-if="hasMore" class="load-more">
            <van-button size="small" plain type="primary" @click="loadMore" :loading="loading">
              {{ $t('common.load_more') }}
            </van-button>
          </div>
        </div>
      </van-tab>
      
      <!-- {{ $t('Warehouse.tab_exchanged') }} -->
      <van-tab :title="$t('Warehouse.tab_exchanged')">
        <div v-if="loading" class="loading-state">
          <van-loading size="24" />
        </div>
        <div v-else class="prize-list">
          <div class="prize-item" v-for="p in exchangedPrizes" :key="p.id">
            <PrizeImage :src="p.goods_image" :name="p.goods_name" class="prize-img" />
            <div class="prize-info">
              <div class="prize-name">{{ p.goods_name }}</div>
              <van-tag type="success">{{ $t('Warehouse.exchanged') }}</van-tag>
              <div class="prize-value">{{ $t('Warehouse.points_label') }} {{ p.exchange_integral }}</div>
            </div>
          </div>
          <van-empty v-if="exchangedPrizes.length === 0" :description="$t('Warehouse.no_exchanged')" />
        </div>
      </van-tab>
      
      <!-- {{ $t('Warehouse.tab_shipped') }} -->
      <van-tab :title="$t('Warehouse.tab_shipped')">
        <div v-if="loading" class="loading-state">
          <van-loading size="24" />
        </div>
        <div v-else class="prize-list">
          <div class="prize-item" v-for="p in shippedPrizes" :key="p.id">
            <PrizeImage :src="p.goods_image" :name="p.goods_name" class="prize-img" />
            <div class="prize-info">
              <div class="prize-name">{{ p.goods_name }}</div>
              <van-tag type="warning">{{ $t('Warehouse.shipped') }}</van-tag>
              <div class="prize-status" v-if="p.status === 2">
                {{ $t('Warehouse.waiting_receipt') }}
              </div>
              <div class="prize-status" v-if="p.status === 4">
                {{ $t('Warehouse.received') }}
              </div>
            </div>
            <div class="prize-actions" v-if="p.status === 2">
              <van-button 
                size="small" 
                type="success" 
                plain 
                @click="confirmReceipt(p.id)"
              >
                {{ $t('Warehouse.confirm_receipt') }}
              </van-button>
            </div>
          </div>
          <van-empty v-if="shippedPrizes.length === 0" :description="$t('Warehouse.no_shipped')" />
        </div>
      </van-tab>
      
    </van-tabs>
    

  </div>
  <RecycleDialog :show="mxDialog.show && mxDialog.kind==='recycle'" :prize="mxDialog.prize" @close="mxDialog.show=false" @success="onMxSuccess" />
  <RedeemDialog :show="mxDialog.show && mxDialog.kind==='redeem'" :prize="mxDialog.prize" @close="mxDialog.show=false" @success="onMxSuccess" />
  <ShipDialog :show="mxDialog.show && mxDialog.kind==='ship'" :prize="mxDialog.prize" @close="mxDialog.show=false" @success="onMxSuccess" />
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast, showDialog } from 'vant'
import { useRouter } from 'vue-router'
import originalApi from '../utils/originalApi'
import api, { userFacingMsg } from '../utils/api'
import { levelLabel } from '../utils/labels' // C5：奖品等级内部值 → 本地化标签
import { useUserStore } from '../stores/user'
// K03 MX 三对话框（回收 / 领码 / 发货）——此前模板已引用但脚本未引入，导致组件解析失败、页面渲染崩溃
import RecycleDialog from '../components/warehouse/RecycleDialog.vue'
import RedeemDialog from '../components/warehouse/RedeemDialog.vue'
import ShipDialog from '../components/warehouse/ShipDialog.vue'

const { t } = useI18n()
const userStore = useUserStore()
const router = useRouter()

const activeTab = ref(0)
const loading = ref(false)
const allPrizes = ref([])

// 分页状态
const page = ref(1)
const limit = ref(20)
const hasMore = ref(true)
const safeBoxPage = ref(1)
const safeBoxHasMore = ref(true)

// 对话框状态



// 分类奖品
const prizes = computed(() => allPrizes.value.filter(p => p.status === 0 && !p.in_safe_box))
const exchangedPrizes = computed(() => allPrizes.value.filter(p => p.status === 1))
const shippedPrizes = computed(() => allPrizes.value.filter(p => p.status === 2 || p.status === 4))



const levelColor = (level) => {
  const map = { 'SSR': 'danger', 'SR': 'warning', 'R': 'primary', 'N': 'default' }
  return map[level] || 'default'
}

const statusText = (status) => {
  const map = { 0: t('Warehouse.status_in_stock'), 1: t('Warehouse.status_exchanged'), 2: t('Warehouse.status_shipped'), 4: t('Warehouse.status_received'), 5: t('Warehouse.status_welfare_reserved') }
  return map[status] || t('Warehouse.status_unknown')
}

const statusClass = (status) => {
  return { 0: 'status-in', 1: 'status-exchanged', 2: 'status-shipped', 4: 'status-received' }[status] || ''
}

// K03 MX 三对话框状态（此前模板引用 mxDialog/openMx/onMxSuccess 但脚本未定义）
const mxDialog = ref({ show: false, kind: '', prize: null })
const openMx = (kind, p) => { mxDialog.value = { show: true, kind, prize: p } }
const onMxSuccess = async () => {
  mxDialog.value.show = false
  await loadPrizes()
}

// K03：并入 MX 元数据——/api/user/prize_items 返回在库奖品的实时回购报价与履约类型
// （prize_id / value_basis / rate / cashout / fulfill_type）。旧版 get_prize_record 不带这些字段，
// 模板以 p.mx 是否存在决定走 MX 三键还是旧版按钮；拉取失败不阻断列表（回落旧版按钮）
const attachMxMeta = async (list) => {
  try {
    const r = await api.get('/user/prize_items')
    const byId = new Map((((r.data || {}).items) || []).map((it) => [it.prize_id, it]))
    for (const p of list) {
      p.prize_id = p.id
      p.mx = byId.get(p.id) || null
    }
  } catch (e) { /* MX 元数据不可用：保留旧版流程 */ }
}

// R7修复: 分离普通奖品和保险柜奖品的加载逻辑
const loadPrizes = async (loadMore = false) => {
  if (!userStore.isLoggedIn) return
  
  loading.value = true
  try {
    // originalApi 已解包原版 {code,msg,data} 的 data 字段
    const res = await originalApi.get('/order/get_prize_record', {
      params: {
        page: page.value,
        limit: limit.value,
        in_safe_box: 0,
      },
    })
    const newData = Array.isArray(res) ? res : (res?.list || [])
    if (loadMore) {
      allPrizes.value = [...allPrizes.value, ...newData]
    } else {
      allPrizes.value = newData
    }
    hasMore.value = newData.length >= limit.value
    await attachMxMeta(allPrizes.value)
  } catch (e) {
    // R8修复: 加载失败时回滚页码，不跳页
    if (loadMore) {
      page.value = Math.max(1, page.value - 1)
    }
    if (!e.handled) showToast(userFacingMsg(e.message, 'Warehouse.load_failed'))
  } finally {
    loading.value = false
  }
}

// 加载更多（分页）
const loadMore = () => {
  if (!hasMore.value || loading.value) return
  page.value++
  loadPrizes(true)
}

// 确认收货（LOOP-K N04 保留：/order/confirm_deliver，奖品状态 2 → 4）
const confirmReceipt = async (prizeId) => {
  try {
    // 实物奖品按 prize_record 状态机确认收货；confirm_deliver 是盲盒订单入口。
    await originalApi.post('/order/confirm_deliver', { prize_id: prizeId })
    showToast(t('Warehouse.receipt_confirmed'))
    loadPrizes()
  } catch (e) {
    if (!e.handled) showToast(userFacingMsg(e.message, 'Warehouse.receipt_failed'))
  }
}

onMounted(() => {
  if (userStore.isLoggedIn) {
    loadPrizes()
  }
})
</script>

<style scoped>
.warehouse { background: var(--bg-subtle); min-height: 100vh; padding-bottom: 50px; }
.prize-list { padding: 10px; }
.prize-item {
  display: flex;
  background: var(--bg-card-solid);
  border-radius: 10px;
  padding: 10px;
  margin-bottom: 10px;
  align-items: center;
  flex-wrap: wrap;
  row-gap: 10px;
}
.prize-img { width: 70px; height: 70px; border-radius: 6px; margin-inline-end: 10px; object-fit: contain; padding: 4px; }
.prize-info { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.prize-name { font-size: 14px; margin-bottom: 4px; color: var(--text-primary); }
.prize-value { font-size: 14px; color: var(--brand-primary-text); margin-top: 4px; }
.prize-status { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.prize-actions { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; }
.prize-actions .van-button { flex: 1 1 auto; }
.loading-state { display: flex; justify-content: center; padding: 40px; }
.ship-form, .transfer-form { padding: 16px; }
.load-more { display: flex; justify-content: center; padding: 16px; }
</style>
