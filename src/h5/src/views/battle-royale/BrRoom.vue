<template>
  <div class="br-room">
    <van-nav-bar :title="$t('nav.br_room')" left-arrow @click-left="$router.back()" />
    <div class="content" v-if="st">
      <div class="quedan">QUEDAN {{ aliveCount }}</div>
      <div class="pot">Premio: {{ mxMoney(st.pool_cents) }}</div>
      <div class="round">Ronda {{ st.round }}</div>
      <div class="elim-log">
        <div v-for="(e, i) in st.eliminated_log" :key="i" class="elim-row">
          <span v-for="m in e.eliminated" :key="m">@user{{ m }} eliminado (Ronda {{ e.round }})</span>
        </div>
      </div>
      <div class="players">
        <div v-for="p in st.players" :key="p.member_id" class="pl" :class="{ dead: !p.alive }">
          J{{ p.member_id }} · {{ mxMoney(p.cum_cents) }}
          <van-tag v-if="!p.alive" type="danger">ELIMINADO</van-tag>
          <van-tag v-else-if="st.status === 'settled'" type="success">GANADOR</van-tag>
        </div>
      </div>
      <van-button v-if="st.status === 'running'" type="primary" block :loading="loading" @click="nextRound">Siguiente ronda</van-button>
      <div class="winner" v-if="st.status === 'settled'">🏆 ¡Sobreviviste la Batalla! Jugador {{ st.winner_member_id }}</div>
    </div>
    <van-loading v-else class="ld" />
  </div>
</template>

<script>
// BR 房间（任务卡 K15 / M22-A FOMO 七元素）：QUEDAN 大字/淘汰流/幸存徽章/观战+入场
import api, { userFacingMsg } from '../../utils/api'
import { fmtMinor } from '../../utils/money' // L01：补 F02 漏导入（fmt 已定义未调用，导入兜底）
import { showToast } from 'vant' // 下一轮失败分支用到，此前未引入（失败即 ReferenceError）

export default {
  name: 'BrRoom',
  data() { return { st: null, loading: false } },
  computed: { aliveCount() { return (this.st.players || []).filter((p) => p.alive).length } },
  async mounted() { this.refresh() },
  methods: {
    fmt(cents) { return fmtMinor(cents) },
    async refresh() {
      try {
        const r = await api.get(`/br/${this.$route.params.roomId}/state`)
        this.st = r.data
      } catch (e) { /* interceptor */ }
    },
    async nextRound() {
      this.loading = true
      try {
        const r = await api.post(`/br/${this.$route.params.roomId}/round`)
        if (r.code !== 200) showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      await this.refresh()
      this.loading = false
    },
  },
}
</script>

<style scoped>
.br-room { min-height: 100vh; background: var(--bg-page); }
.content { padding: 14px; }
.quedan { text-align: center; font-size: 34px; font-weight: 900; color: var(--danger); }
.pot, .round { text-align: center; font-weight: 700; color: var(--text-primary); margin: 4px 0; }
.elim-log { background: #1a1a2e; color: #ff6b6b; border-radius: 10px; padding: 10px; font-size: 12px; margin: 12px 0; max-height: 100px; overflow-y: auto; }
.players { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 12px; }
.pl { overflow-wrap: anywhere; background: var(--bg-card-solid); border-radius: 8px; padding: 8px 10px; font-size: 12px; display: flex; gap: 6px; align-items: center; }
.pl.dead { color: var(--text-secondary); text-decoration: line-through; }
.winner { background: #fff7e6; color: #b45309; border-radius: 10px; padding: 14px; text-align: center; font-weight: 800; }
</style>
