<template>
  <div class="pvp-room">
    <van-nav-bar :title="$t('nav.pvp_room')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="pot">🧧 {{ fmt(2 * 10000) }} en juego</div>
      <div class="pvp-card" v-for="(p, i) in players" :key="i">
        <span>Jugador {{ p.member_id }}</span>
        <b>{{ fmt(p.value_cents) }}</b>
      </div>
      <div class="winner" v-if="winner">🏆 Ganador: Jugador {{ winner }}</div>
      <div class="actions" v-if="!settled">
        <van-button type="primary" block :loading="loading" @click="create">Abrir sala ({{ fmt(10000) }})</van-button>
        <van-field v-model="roomId" placeholder="Room ID" class="mt" />
        <van-button type="primary" block class="mt" :loading="joining" @click="join">Unirme</van-button>
      </div>
      <van-button block plain class="mt" v-if="settled" @click="share">{{ $t('fo.share') }}</van-button>
    </div>
  </div>
</template>

<script>
// PVP 拆红包页（任务卡 K09 / M19#7）
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入

export default {
  name: 'PvpRoom',
  data() { return { players: [], winner: null, settled: false, roomId: '', loading: false, joining: false } },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    async create() {
      this.loading = true
      try {
        const r = await api.post('/battle/pvp/create', { box_id: 8009 })
        if (r.code === 200) { this.roomId = r.data.room_id; showToast('Sala: ' + r.data.room_id) } else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async join() {
      this.joining = true
      try {
        const r = await api.post('/battle/pvp/join', { room_id: this.roomId.trim() })
        if (r.code === 200) {
          const st = await api.get('/battle/' + this.roomId.trim())
          const entries = (st.data.entries || []).map((e) => ({ member_id: e.member_id, value_cents: e.total_cents }))
          this.players = entries
          this.settled = true
          this.winner = st.data.winner_member_id
        } else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.joining = false
    },
    share() {
      const text = '¡Gané el duelo PVP en Caja Misteriosa MX! 🧧'
      if (navigator.clipboard) navigator.clipboard.writeText(text)
      showToast(this.$t('common.copy_success'))
    },
  },
}
</script>

<style scoped>
.content { padding: 14px; }
.pot { text-align: center; font-size: 22px; font-weight: 900; color: var(--danger); margin-bottom: 14px; }
.pvp-card { background: var(--bg-card-solid); border-radius: 10px; padding: 12px; margin-bottom: 8px; display: flex; justify-content: space-between; }
.winner { background: #fff7e6; color: #b45309; border-radius: 10px; padding: 12px; text-align: center; font-weight: 800; margin: 10px 0; }
.mt { margin-top: 10px; }
</style>
