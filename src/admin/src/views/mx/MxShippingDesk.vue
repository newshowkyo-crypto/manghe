<template>
  <section class="shipping-desk">
    <h2>发货管理</h2>
    <div class="tabs">
      <button v-for="tab in tabs" :key="tab.value" @click="load(tab.value)">{{ tab.label }}</button>
    </div>
    <table v-if="items.length"><thead><tr><th>运单号</th><th>状态</th><th>收件人</th><th>操作</th></tr></thead><tbody>
      <tr v-for="item in items" :key="item.shipping_id"><td>{{ item.label_no || item.shipping_id }}</td><td>{{ item.status }}</td><td>{{ item.recipient_name }}</td><td><button @click="mark(item)">标记异常</button><button v-if="!item.label_no" @click="cancel(item)">取消发货</button></td></tr>
    </tbody></table>
    <p v-else>该队列暂无发货单。</p>
  </section>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const items = ref([])
const tabs = [
  { value: 'creating', label: '待创建' },
  { value: 'queued', label: '已创建' },
  { value: 'in_transit', label: '运输中' },
  { value: 'delivered', label: '已签收' },
  { value: 'incident', label: '有异常' },
]
async function load(status) { const r = await api.get('/shipping/queue', { params: { status } }); items.value = r.data?.items || [] }
async function mark(item) { const note = window.prompt('请输入理由 de la incidencia'); if (note) { await api.post(`/shipping/${item.shipping_id}/incident`, { note }); await load('incident') } }
async function cancel(item) { if (window.confirm('确认取消此发货？')) { await api.post(`/shipping/${item.shipping_id}/cancel`); await load('creating') } }
onMounted(() => load('creating'))
</script>
<style scoped>
.shipping-desk { padding: 20px; }
.tabs { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
button { min-height: 36px; padding: 6px 12px; cursor: pointer; }
table { width: 100%; border-collapse: collapse; } th, td { padding: 8px; border-bottom: 1px solid #ddd; text-align: left; }
</style>
