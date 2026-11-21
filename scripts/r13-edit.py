from pathlib import Path
root=Path(__file__).resolve().parents[1]
def read(n):return (root/n).read_text(encoding='utf-8')
def write(n,s):(root/n).write_text(s,encoding='utf-8')
n='src/api/routes/pay.js';s=read(n)
start=s.index('// ==================== 购买商品到仓库')
end=s.index('// ==================== 获取盲盒价格',start)
s=s[:start]+'''const shop = require('../lib/shop');
shop.ensureShopTables(getDB());
function shopAction(action) {
  return (req,res) => {
    try { return res.json({code:200,msg:'success',data:action(getDB(),req.user.id,req.body)}); }
    catch(e) {
      if (!e.businessCode) console.error('[shop]', e.code || 'STORAGE_ERROR');
      return res.json({code:e.businessCode || 500,msg:e.businessCode ? e.message : '购买失败，请使用相同请求号重试',data:null});
    }
  };
}
router.post('/quote_goods', shopAction((db,id,body) => shop.quote(db,id,shop.inputs(body)).result));
router.post('/buy_goods_to_warehouse', shopAction(shop.purchase));

'''+s[end:]
write(n,s)
n='src/api/routes/order-ext.js';s=read(n)
s=s.replace("const router = express.Router();","const router = express.Router();\nconst shop = require('../lib/shop');\nshop.ensureShopTables(getDB());",1)
start=s.index('// ==================== 商品订单')
end=s.index('// ==================== 奖品记录',start)
s=s[:start]+'''// 商品订单：不传status表示全部；显式0仍只查待支付。
router.get('/get_goods_order', (req,res) => {
  const db=getDB(), page=Number(req.query.page || 1), limit=20;
  const status=req.query.status;
  if (!Number.isSafeInteger(page) || page<1 || page>1000000 ||
      (status!==undefined && status!=='all' && !['0','1','2','3','4','9'].includes(String(status))))
    return res.json({code:400,msg:'分页或状态不合法',data:null});
  let where='go.member_id=?'; const args=[req.user.id];
  if (status!==undefined && status!=='all') {where+=' AND go.status=?';args.push(Number(status));}
  const total=db.prepare(`SELECT COUNT(*) AS n FROM goods_order go WHERE ${where}`).get(...args).n;
  const list=db.prepare(`SELECT go.*,g.name AS goods_name,g.cover AS goods_image FROM goods_order go
    LEFT JOIN goods g ON go.goods_id=g.id WHERE ${where} ORDER BY go.id DESC LIMIT ? OFFSET ?`)
    .all(...args,limit,(page-1)*limit).map(o=>shop.describeOrder(db,o));
  res.json({code:200,msg:'success',data:{list,total,page,limit}});
});
router.get('/get_goods_order_info', (req,res) => {
  const db=getDB(), id=Number(req.query.order_id);
  const no=req.query.order_no;
  if ((!Number.isSafeInteger(id) || id<=0) && (typeof no!=='string' || !no || no.length>100))
    return res.json({code:400,msg:'订单标识不合法',data:null});
  const byId=Number.isSafeInteger(id) && id>0;
  const order=db.prepare(`SELECT go.*,g.name AS goods_name,g.cover AS goods_image FROM goods_order go
    LEFT JOIN goods g ON go.goods_id=g.id WHERE ${byId?'go.id':'go.order_no'}=? AND go.member_id=?`)
    .get(byId?id:no,req.user.id);
  if (!order) return res.json({code:404,msg:'订单不存在',data:null});
  res.json({code:200,msg:'success',data:shop.describeOrder(db,order)});
});

'''+s[end:];write(n,s)
n='src/h5/src/views/MyOrders.vue';s=read(n)
s=s.replace('¥{{ order.price }}','{{ money(order.price, order) }}').replace('¥{{ order.total }}','{{ money(order.total, order) }}')
s=s.replace('    </div>\n  </div>\n</template>', '''    </div>
    <van-button v-if="!loading && !error && orders.length < total" block :loading="loadingMore" @click="loadMore">{{ $t('shopContract.load_more') }}</van-button>
  </div>
</template>''',1)
s=s.replace("import originalApi from '../utils/originalApi'","import originalApi from '../utils/originalApi'\nimport { formatOrderMoney } from '../utils/shopMoney'")
s=s.replace('const orders = ref([])',"const orders = ref([])\nconst total = ref(0), page = ref(1), loadingMore = ref(false)\nconst money = (value, order) => formatOrderMoney(value, order, t('shopContract.amount_review'))")
s=s.replace("    4: t('MyOrders.status_cancelled')","    4: t('MyOrders.status_cancelled'),\n    9: t('MyOrders.status_cancelled')")
s=s.replace("    const res = await originalApi.get('/order/get_goods_order', { params: { page: 1, status: 0 } })\n    orders.value = Array.isArray(res) ? res : (res?.list || [])", "    const res = await originalApi.get('/order/get_goods_order', { params: { page: 1 } })\n    orders.value = res?.list || []\n    total.value = res?.total || 0\n    page.value = 1")
s=s.replace('const viewDetail = (order) => {', '''const loadMore = async () => {
  if (loadingMore.value) return
  loadingMore.value = true
  try {
    const res = await originalApi.get('/order/get_goods_order', { params: { page: page.value + 1 } })
    orders.value.push(...res.list)
    total.value = res.total
    page.value++
  } finally { loadingMore.value = false }
}
const viewDetail = (order) => {''')
write(n,s)
n='src/h5/src/views/my/OrderDetails.vue';s=read(n)
s=s.replace('¥{{ detail.price }}','{{ money(detail.price) }}').replace('¥{{ detail.total }}','{{ money(detail.total) }}')
s=s.replace("import originalApi from '../../utils/originalApi'", "import originalApi from '../../utils/originalApi'\nimport { formatOrderMoney } from '../../utils/shopMoney'\nimport { useI18n } from 'vue-i18n'\nconst { t } = useI18n()")
s=s.replace('const detail = ref(null)', "const detail = ref(null)\nconst money = value => formatOrderMoney(value, detail.value, t('shopContract.amount_review'))")
s=s.replace("  const map = { 0: '待付款', 1: '待发货', 2: '已发货', 3: '已完成', 4: '已取消' }", "  const map = { 0:t('MyOrders.status_pending'),1:t('MyOrders.status_paid'),2:t('MyOrders.status_shipped'),3:t('MyOrders.status_completed'),4:t('MyOrders.status_cancelled'),9:t('MyOrders.status_cancelled') }")
s=s.replace("return map[status] || '未知'","return map[status] || t('MyOrders.status_unknown')")
write(n,s)
n='src/h5/src/views/shop/ConfirmOrder.vue';s=read(n)
s=s.replace('¥{{ goodsInfo.price }}','{{ money(quote?.unit_price) }}').replace('¥{{ shippingFee }}','{{ money(quote?.shipping_minor) }}').replace('¥{{ totalAmount }}','{{ money(quote?.total) }}')
s=s.replace(':max="goodsInfo.stock || 99"',':max="goodsInfo.stock === -1 ? 50 : Math.min(goodsInfo.stock, 50)"')
s=s.replace('type="primary" round @click="handleSubmit"','type="primary" round :loading="submitting" :disabled="!quote || quoting" @click="handleSubmit"')
s=s.replace("import { ref, computed, onMounted } from 'vue'","import { ref, watch, onMounted } from 'vue'")
s=s.replace("import originalApi from '../../utils/originalApi'","import originalApi from '../../utils/originalApi'\nimport { formatOrderMoney } from '../../utils/shopMoney'")
start=s.index('const shippingFee = computed')
end=s.index('const selectAddress',start)
s=s[:start]+'''const quote = ref(null), quoting = ref(false), submitting = ref(false)
let quoteSequence = 0
const money = value => formatOrderMoney(value, quote.value, t('shopContract.amount_review'))
const refreshQuote = async () => {
  const sequence = ++quoteSequence
  quote.value = null
  if (!goodsInfo.value) return
  quoting.value = true
  try {
    const result = await originalApi.post('/pay/quote_goods', { goods_id: goodsInfo.value.id, count: quantity.value })
    if (sequence === quoteSequence) quote.value = result
  } finally { if (sequence === quoteSequence) quoting.value = false }
}
watch(quantity, () => { refreshQuote().catch(() => {}) })

'''+s[end:]
start=s.index('const handleSubmit = async')
end=s.index('const loadData = async',start)
s=s[:start]+'''const handleSubmit = async () => {
  if (submitting.value || !quote.value || quoting.value) return
  if (!selectedAddress.value) { showToast(t('confirmOrder.select_address_toast')); return }
  const body = { goods_id: goodsInfo.value.id, count: quantity.value, address_id: selectedAddress.value.id, quote_hash: quote.value.quote_hash }
  const signature = JSON.stringify(body)
  let intent
  try { intent = JSON.parse(sessionStorage.getItem('shop_purchase_intent') || 'null') } catch {}
  if (intent?.signature !== signature) {
    intent = { signature, request_id: crypto.randomUUID() }
    sessionStorage.setItem('shop_purchase_intent', JSON.stringify(intent))
  }
  submitting.value = true
  try {
    const result = await originalApi.post('/pay/buy_goods_to_warehouse', { ...body, request_id: intent.request_id })
    await router.replace({ path:'/pages/shop/paySuccess', query:{ order_no:result.order_no } })
  } catch {
    // Keep this intent for a network retry. A changed quote/quantity creates a new intent.
    await refreshQuote().catch(() => {})
  } finally { submitting.value = false }
}

'''+s[end:]
s=s.replace('    goodsInfo.value = goodsRes || null','    goodsInfo.value = goodsRes || null\n    await refreshQuote()')
write(n,s)
n='src/h5/src/views/shop/PaySuccess.vue';s=read(n)
s=s.replace('    <div class="success-content">','''    <van-loading v-if="loading" />
    <van-empty v-else-if="!paid" :description="$t('shopContract.payment_unconfirmed')">
      <van-button @click="loadOrder">{{ $t('commonPage.reload') }}</van-button>
    </van-empty>
    <div v-else class="success-content">''')
s=s.replace('¥{{ amount }}','{{ amount }}')
start=s.index('<script setup>');end=s.index('</script>',start)
s=s[:start]+'''<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import originalApi from '../../utils/originalApi'
import { formatOrderMoney } from '../../utils/shopMoney'
const { t } = useI18n()
const route = useRoute(), detail = ref(null), loading = ref(true)
const orderNo = computed(() => detail.value?.order_no || '')
const paid = computed(() => detail.value?.payment_status === 'paid' && [1,2,3].includes(detail.value?.status))
const amount = computed(() => formatOrderMoney(detail.value?.total, detail.value, t('shopContract.amount_review')))
const loadOrder = async () => {
  loading.value = true
  try { detail.value = await originalApi.get('/order/get_goods_order_info', { params: { order_no: route.query.order_no } }) }
  catch { detail.value = null }
  finally { loading.value = false }
}
onMounted(loadOrder)
'''+s[end:];write(n,s)
print('Shop routes and UI updated')
