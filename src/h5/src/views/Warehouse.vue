<template>
  <div class="warehouse">
    <van-nav-bar :title="$t('Warehouse.title')" />
    
    <van-tabs v-model:active="activeTab">
      <!-- {{ $t('Warehouse.tab_in_stock') }} -->
      <van-tab :title="$t('Warehouse.tab_in_stock')">
        <!-- 游客：以登录引导替代空仓库提示（登录后的各分支保持不变） -->
        <van-empty v-if="!userStore.isLoggedIn" :description="$t('common.login_to_view')">
          <van-button @click="$router.push('/login')">{{ $t('login.title') }}</van-button>
        </van-empty>
        <div v-else-if="loading" class="loading-state">
          <van-loading size="24" />
        </div>
        
        <div v-else class="prize-list">
          <div class="prize-item" v-for="p in prizes" :key="p.id">
            <img :src="p.goods_image || placeholder" class="prize-img" loading="lazy" />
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
              <template v-else>
              <van-button
                v-if="p.status === 0"
                size="small"
                type="primary"
                plain
                @click="exchange(p.id)"
              >
                {{ $t('Warehouse.exchange_points') }}
              </van-button>
              <van-button
                v-if="p.status === 0"
                size="small"
                type="warning"
                plain
                @click="showShipDialog(p.id)"
              >
                {{ $t('Warehouse.ship_goods') }}
              </van-button>
              <van-button
                v-if="p.status === 0"
                size="small" 
                type="success" 
                plain 
                @click="toggleSafeBox(p.id, 1)"
              >
                {{ $t('Warehouse.to_safe_box') }}
              </van-button>
              <van-button 
                v-if="p.status === 0" 
                size="small" 
                type="default" 
                plain 
                @click="showTransferDialog(p.id)"
              >
                {{ $t('Warehouse.transfer') }}
              </van-button>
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
            <img :src="p.goods_image || placeholder" class="prize-img" loading="lazy" />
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
            <img :src="p.goods_image || placeholder" class="prize-img" loading="lazy" />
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
      
      <!-- 保险柜 -->
      <van-tab :title="$t('Warehouse.tab_safe_box')">
        <div v-if="loading" class="loading-state">
          <van-loading size="24" />
        </div>
        <div v-else class="prize-list">
          <div class="prize-item" v-for="p in safeBoxPrizes" :key="p.id">
            <img :src="p.goods_image || placeholder" class="prize-img" loading="lazy" />
            <div class="prize-info">
              <div class="prize-name">{{ p.goods_name }}</div>
              <van-tag type="primary">{{ $t('Warehouse.in_safe_box') }}</van-tag>
            </div>
            <div class="prize-actions">
              <van-button 
                size="small" 
                type="primary" 
                plain 
                @click="toggleSafeBox(p.id, 0)"
              >
                {{ $t('Warehouse.out_safe_box') }}
              </van-button>
            </div>
          </div>
          <van-empty v-if="safeBoxPrizes.length === 0" :description="$t('Warehouse.no_safe_box')" />
          
          <!-- 加载更多保险柜奖品 -->
          <div v-if="safeBoxHasMore" class="load-more">
            <van-button size="small" plain type="primary" @click="loadMoreSafeBox" :loading="loading">
              {{ $t('common.load_more') }}
            </van-button>
          </div>
        </div>
      </van-tab>
    </van-tabs>
    
    <!-- 发货对话框 -->
    <van-dialog
      v-model:show="shipDialogVisible"
      :title="$t('Warehouse.ship_goods')"
      show-cancel-button
      @confirm="applyDeliver"
    >
      <div class="ship-form">
        <van-field
          v-model="selectedAddress"
          :label="$t('Warehouse.select_address')"
          readonly
          @click="showAddressList = true"
        />
      </div>
    </van-dialog>
    
    <!-- 转赠对话框 -->
    <van-dialog
      v-model:show="transferDialogVisible"
      :title="$t('Warehouse.transfer')"
      show-cancel-button
      @confirm="transferPrize"
    >
      <div class="transfer-form">
        <van-field
          v-model="transferTarget"
          :label="$t('Warehouse.target_user')"
          :placeholder="$t('Warehouse.target_user_placeholder')"
        />
        <van-field
          v-model="transferNote"
          :label="$t('Warehouse.transfer_note')"
          :placeholder="$t('Warehouse.transfer_note_placeholder')"
        />
      </div>
    </van-dialog>
    
    <!-- 地址选择 -->
    <van-action-sheet
      v-model:show="showAddressList"
      :actions="addressActions"
      @select="onSelectAddress"
    />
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
import api from '../utils/api'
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
const safeBoxPrizes = ref([])
const addresses = ref([])

// 分页状态
const page = ref(1)
const limit = ref(20)
const hasMore = ref(true)
const safeBoxPage = ref(1)
const safeBoxHasMore = ref(true)

// 对话框状态
const shipDialogVisible = ref(false)
const transferDialogVisible = ref(false)
const showAddressList = ref(false)
const currentPrizeId = ref(null)
const selectedAddress = ref('')
const selectedAddressId = ref(null)
const transferTarget = ref('')
const transferNote = ref('')

const placeholder = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect fill="%23eee" width="80" height="80"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="10" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3EImage%3C/text%3E%3C/svg%3E'

// 分类奖品
const prizes = computed(() => allPrizes.value.filter(p => p.status === 0 && !p.in_safe_box))
const exchangedPrizes = computed(() => allPrizes.value.filter(p => p.status === 1))
const shippedPrizes = computed(() => allPrizes.value.filter(p => p.status === 2 || p.status === 4))

const addressActions = computed(() => addresses.value.map(a => ({
  name: `${a.consignee} ${a.mobile} ${a.detail}`,
  id: a.id,
})))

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
  await Promise.all([loadPrizes(), loadSafeBoxPrizes()])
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
    showToast(e.message || t('Warehouse.load_failed'))
  } finally {
    loading.value = false
  }
}

// R7修复: 分离保险柜奖品加载逻辑
const loadSafeBoxPrizes = async (loadMore = false) => {
  if (!userStore.isLoggedIn) return
  
  loading.value = true
  try {
    const safeRes = await originalApi.get('/order/get_prize_record', {
      params: {
        page: safeBoxPage.value,
        limit: limit.value,
        in_safe_box: 1,
      },
    })
    const safeData = Array.isArray(safeRes) ? safeRes : (safeRes?.list || [])
    if (loadMore) {
      safeBoxPrizes.value = [...safeBoxPrizes.value, ...safeData]
    } else {
      safeBoxPrizes.value = safeData
    }
    safeBoxHasMore.value = safeData.length >= limit.value
  } catch (e) {
    // R8修复: 加载失败时回滚页码，不跳页
    if (loadMore) {
      safeBoxPage.value = Math.max(1, safeBoxPage.value - 1)
    }
    showToast(e.message || t('Warehouse.load_failed'))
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

// 加载更多保险柜奖品
const loadMoreSafeBox = () => {
  if (!safeBoxHasMore.value || loading.value) return
  safeBoxPage.value++
  loadSafeBoxPrizes(true)
}

const loadAddresses = async () => {
  try {
    const res = await originalApi.get('/member/my_address')
    addresses.value = Array.isArray(res) ? res : (res?.list || [])
    if (addresses.value.length > 0) {
      selectedAddressId.value = addresses.value[0].id
      selectedAddress.value = `${addresses.value[0].consignee} ${addresses.value[0].mobile}`
    }
  } catch (e) {
    console.error('Failed to load addresses:', e)
  }
}

const exchange = async (prizeId) => {
  try {
    const res = await originalApi.post('/order/prize_exchange', { prize_id: prizeId })
    showToast(t('Warehouse.exchange_success_template', { points: res?.exchange_integral ?? 0 }))
    loadPrizes()
  } catch (e) {
    showToast(e.message || t('Warehouse.exchange_failed'))
  }
}

const showShipDialog = (prizeId) => {
  if (addresses.value.length === 0) {
    showToast(t('Warehouse.no_address'))
    return
  }
  router.push({ path: '/pages/warehouse/pickOrder', query: { prize_id: prizeId } })
}

const confirmReceipt = async (prizeId) => {
  try {
    // 实物奖品按 prize_record 状态机确认收货；confirm_receipt 是盲盒订单入口。
    await originalApi.post('/order/confirm_deliver', { prize_id: prizeId })
    showToast(t('Warehouse.receipt_confirmed'))
    loadPrizes()
  } catch (e) {
    showToast(e.message || t('Warehouse.receipt_failed'))
  }
}

const toggleSafeBox = async (prizeId, inSafeBox) => {
  try {
    await originalApi.post('/order/prize_safe_box', {
      prize_id: prizeId,
      in_safe_box: inSafeBox,
    })
    showToast(inSafeBox ? t('Warehouse.to_safe_box_success') : t('Warehouse.out_safe_box_success'))
    await Promise.all([loadPrizes(), loadSafeBoxPrizes()])
  } catch (e) {
    showToast(e.message || t('Warehouse.safe_box_failed'))
  }
}

const showTransferDialog = (prizeId) => {
  currentPrizeId.value = prizeId
  transferTarget.value = ''
  transferNote.value = ''
  transferDialogVisible.value = true
}

const transferPrize = async () => {
  if (!transferTarget.value) {
    showToast(t('Warehouse.target_user_required'))
    return
  }
  
  try {
    await originalApi.post('/order/prize_give', {
      prize_id: currentPrizeId.value,
      to_uid: transferTarget.value,
      note: transferNote.value,
    })
    showToast(t('Warehouse.transfer_success'))
    loadPrizes()
  } catch (e) {
    showToast(e.message || t('Warehouse.transfer_failed'))
  }
}

const onSelectAddress = (action) => {
  selectedAddressId.value = action.id
  selectedAddress.value = action.name
  showAddressList.value = false
}

// 旧版发货对话框确认（此前模板 @confirm="applyDeliver" 已引用但脚本未定义，点确认无响应）
const applyDeliver = async () => {
  if (!selectedAddressId.value || !currentPrizeId.value) {
    showToast(t('Warehouse.no_address'))
    return
  }
  try {
    await originalApi.post('/order/apply_deliver', {
      prize_id: currentPrizeId.value,
      address_id: selectedAddressId.value,
    })
    showToast(t('Warehouse.deliver_applied'))
    loadPrizes()
  } catch (e) {
    showToast(e.message || t('Warehouse.deliver_failed'))
  }
}

onMounted(() => {
  if (userStore.isLoggedIn) {
    loadPrizes()
    loadSafeBoxPrizes()  // R7修复: 分离保险柜奖品加载
    loadAddresses()
  }
})
</script>

<style scoped>
.warehouse { min-height: 100vh; padding-bottom: 50px; }
.prize-list { padding: 10px; }
.prize-item {
  display: flex;
  background: var(--bg-card-solid);
  border-radius: 10px;
  padding: 10px;
  margin-bottom: 10px;
  align-items: center;
}
.prize-img { width: 70px; height: 70px; border-radius: 6px; margin-right: 10px; }
.prize-info { flex: 1; }
.prize-name { font-size: 14px; margin-bottom: 4px; color: var(--text-primary); }
.prize-value { font-size: 12px; color: var(--danger); margin-top: 4px; }
.prize-status { font-size: 12px; color: var(--text-secondary); margin-top: 2px; }
.prize-actions { display: flex; flex-direction: column; gap: 6px; }
.loading-state { display: flex; justify-content: center; padding: 40px; }
.ship-form, .transfer-form { padding: 16px; }
.load-more { display: flex; justify-content: center; padding: 16px; }
</style>
