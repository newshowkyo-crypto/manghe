<template>
  <section class="shipping-desk">
    <h2>Envíos</h2>
    <div class="tabs">
      <button v-for="tab in tabs" :key="tab.value" @click="load(tab.value)">{{ tab.label }}</button>
    </div>
    <table v-if="items.length"><thead><tr><th>Guía</th><th>Estado</th><th>Destinatario</th><th>Acciones</th></tr></thead><tbody>
      <tr v-for="item in items" :key="item.shipping_id"><td>{{ item.label_no || item.shipping_id }}</td><td>{{ item.status }}</td><td>{{ item.recipient_name }}</td><td><button @click="mark(item)">Marcar incidencia</button><button v-if="!item.label_no" @click="cancel(item)">Cancelar envío</button></td></tr>
    </tbody></table>
    <p v-else>No hay envíos en esta cola.</p>
  </section>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'
const items = ref([])
const tabs = [
  { value: 'creating', label: 'Por crear' },
  { value: 'queued', label: 'Creado' },
  { value: 'in_transit', label: 'En tránsito' },
  { value: 'delivered', label: 'Entregado' },
  { value: 'incident', label: 'Con incidencia' },
]
async function load(status) { const r = await api.get('/shipping/queue', { params: { status } }); items.value = r.data?.items || [] }
async function mark(item) { const note = window.prompt('Motivo de la incidencia'); if (note) { await api.post(`/shipping/${item.shipping_id}/incident`, { note }); await load('incident') } }
async function cancel(item) { if (window.confirm('¿Cancelar este envío?')) { await api.post(`/shipping/${item.shipping_id}/cancel`); await load('creating') } }
onMounted(() => load('creating'))
</script>
<style scoped>
.shipping-desk { padding: 20px; }
.tabs { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
button { min-height: 36px; padding: 6px 12px; cursor: pointer; }
table { width: 100%; border-collapse: collapse; } th, td { padding: 8px; border-bottom: 1px solid #ddd; text-align: left; }
</style>
