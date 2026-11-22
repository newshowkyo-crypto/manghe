<template>
  <div class="box-meta">
    <el-card>
      <template #header><b>Meta de productos MX</b>（H03：price/odds/value/cashout 编辑；EV 守卫服务端强制）</template>
      <el-select v-model="boxId" placeholder="Seleccionar caja" style="width: 260px" @change="load">
        <el-option v-for="b in boxes" :key="b.id" :label="`${b.id} · ${b.name}`" :value="b.id" />
      </el-select>

      <template v-if="loaded">
        <el-form inline style="margin-top: 14px">
          <el-form-item label="Precio (minor)">
            <el-input-number v-model="price" :min="1" controls-position="right" />
          </el-form-item>
          <el-form-item>
            <el-tag :type="previewEv.ok ? 'success' : 'danger'">
              EV: {{ previewEv.ev }} · Σodds: {{ previewSum }}/10000 · {{ previewEv.ok ? 'VÁLIDO' : 'INVÁLIDO' }}
            </el-tag>
          </el-form-item>
        </el-form>

        <el-table :data="rows" size="small">
          <el-table-column prop="bg_id" label="ID" width="60" />
          <el-table-column prop="goods_name" label="Producto" min-width="140" />
          <el-table-column label="odds_bps" width="150">
            <template #default="{ row }"><el-input-number v-model="row.odds_bps" :min="0" :max="10000" size="small" controls-position="right" /></template>
          </el-table-column>
          <el-table-column label="value_cents" width="150">
            <template #default="{ row }"><el-input-number v-model="row.value_cents" :min="0" size="small" controls-position="right" /></template>
          </el-table-column>
          <el-table-column label="cashout_rate_bps" width="170">
            <template #default="{ row }"><el-input-number v-model="row.cashout_rate_bps" :min="0" :max="10000" size="small" controls-position="right" /></template>
          </el-table-column>
          <el-table-column label="fulfill_type" width="150">
            <template #default="{ row }">
              <el-select v-model="row.fulfill_type" size="small">
                <el-option label="digital" value="digital" /><el-option label="stock" value="stock" /><el-option label="dropship" value="dropship" />
              </el-select>
            </template>
          </el-table-column>
        </el-table>

        <el-button type="primary" style="margin-top: 14px" :loading="saving" @click="save">Guardar (EV guard)</el-button>
        <p class="tip">Nota: el precio base MX no sincroniza country_price (CO/CL/PE) — tarea de operación aparte.</p>
      </template>
    </el-card>
  </div>
</template>

<script setup>
// H03：mx_meta 可视化编辑（盒选择→品项行编辑→实时 EV 预览→保存走服务端守卫）
import { ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'

const boxes = ref([])
const boxId = ref(null)
const price = ref(0)
const rows = ref([])
const loaded = ref(false)
const saving = ref(false)

const previewSum = computed(() => rows.value.reduce((s, r) => s + (Number(r.odds_bps) || 0), 0))
const previewEv = computed(() => {
  const ev = rows.value.reduce((s, r) => s + (Number(r.odds_bps) || 0) * (Number(r.value_cents) || 0), 0) / 10000
  const ok = previewSum.value === 10000 && ev >= price.value
  return { ev: Math.floor(ev), ok }
})

async function load() {
  if (!boxId.value) return
  try {
    const r = await api.get(`/boxmeta/${boxId.value}`)
    price.value = r.data.price_cents
    rows.value = r.data.items.map((i) => ({ bg_id: i.bg_id, goods_name: i.goods_name, odds_bps: i.mx.odds_bps || 0, value_cents: i.mx.value_cents || 0, cashout_rate_bps: i.mx.cashout_rate_bps || 0, fulfill_type: i.mx.fulfill_type || 'dropship' }))
    loaded.value = true
  } catch (e) { /* interceptor */ }
}

async function save() {
  if (!previewEv.value.ok) { ElMessage.error(`EV guard: Σodds=${previewSum.value}/10000, EV=${previewEv.ev} < precio=${price.value}`); return }
  saving.value = true
  try {
    const r = await api.post(`/boxmeta/${boxId.value}`, { price_cents: price.value, items: rows.value.map((r) => ({ bg_id: r.bg_id, odds_bps: r.odds_bps, value_cents: r.value_cents, cashout_rate_bps: r.cashout_rate_bps, fulfill_type: r.fulfill_type })) })
    if (r.code === 200) ElMessage.success('Guardado (EV válido)')
    else ElMessage.error(r.msg)
  } catch (e) { /* interceptor */ }
  saving.value = false
}

onMounted(async () => {
  try {
    const fl = await api.get('/mx/boxes_lite')
    boxes.value = (fl.data && fl.data.boxes) || []
  } catch { /* 降级：手动输入盒 ID */ }
})
</script>

<style scoped>
.box-meta { padding: 4px; }
.tip { color: #999; font-size: 12px; margin-top: 8px; }
</style>
