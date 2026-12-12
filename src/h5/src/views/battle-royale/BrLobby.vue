<template>
  <div class="br-lobby">
    <van-nav-bar :title="$t('nav.br_lobby')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="hero">
        <!-- 空态：没有房间时用 br.no_rooms 取代「QUEDAN / Premio actual」两行 -->
        <div v-if="!rooms.length" class="no-rooms">{{ $t('br.no_rooms') }}</div>
        <template v-else>
          <div class="quedan">QUEDAN {{ need }} PLAZAS</div>
          <div class="pot">Premio actual: {{ fmt(lastPot) }}</div>
        </template>
        <div class="comm">15% comisión · probabilidades transparentes</div>
      </div>
      <van-button type="primary" block :loading="loading" @click="create">Crear sala (8 jugadores)</van-button>
      <div class="rooms">
        <h4>Salas abiertas</h4>
        <button type="button" v-for="r in rooms" :key="r.room_id" class="room-row" @click="$router.push('/br/' + r.room_id)">
          <span>{{ r.room_id.slice(0, 10) }}…</span>
          <span>{{ r.joined }}/{{ r.n_players }}</span>
          <b>{{ fmt(r.entry_fee_cents) }}</b>
        </button>
      </div>
    </div>
  </div>
</template>

<script>
// BR 大厅（任务卡 K15 / M22-A）：QUEDAN 倒数 + 奖池实时 + 房列表（观战=点开未满房）
import api, { userFacingMsg } from '../../utils/api'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入
import { showToast } from 'vant' // 创建房间失败分支用到，此前未引入（失败即 ReferenceError）

export default {
  name: 'BrLobby',
  data() { return { rooms: [], lastPot: 0, need: 7, loading: false } },
  async mounted() { this.load() },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    async load() {
      try {
        const r = await api.get('/br/list?status=enrolling')
        this.rooms = (r.data.rooms || []).slice(0, 10)
        if (this.rooms.length) {
          const first = this.rooms[0]
          this.need = first.n_players - first.joined
          this.lastPot = first.pool_cents
        } else {
          this.lastPot = 0
          this.need = 7
        }
      } catch (e) { /* interceptor */ }
    },
    async create() {
      this.loading = true
      try {
        const r = await api.post('/br/create', { box_id: 8001, n: 8 })
        if (r.code === 200) this.$router.push('/br/' + r.data.room_id)
        else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.content { padding: 14px; }
.hero { background: linear-gradient(160deg, #5b21b6, #312e81); color: #fff; border-radius: 16px; padding: 22px; text-align: center; margin-bottom: 16px; }
.quedan { font-size: 30px; font-weight: 900; }
.pot { font-size: 16px; margin: 8px 0 4px; color: #fde047; font-weight: 800; }
.comm { font-size: 13px; line-height: 1.5; }
.rooms { margin-top: 14px; }
/* 标题与房间行里的文字原先靠继承 body 的文字色：显式写成令牌，暗色主题下不依赖继承 */
.rooms h4 { margin: 0 0 8px; color: var(--text-primary); }
.room-row { font: inherit; background: var(--bg-card-solid); color: var(--text-primary); border: none; width: 100%; gap: 8px; text-align: start; overflow-wrap: anywhere; display: flex; align-items: center; flex-wrap: wrap; min-height: 48px; justify-content: space-between; border-radius: 8px; padding: 10px 12px; margin-bottom: 6px; cursor: pointer; font-size: 14px; }
</style>
