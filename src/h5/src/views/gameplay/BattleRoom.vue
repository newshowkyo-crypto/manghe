<template>
  <div class="bt-room">
    <van-nav-bar :title="$t('nav.battle_room')" left-arrow @click-left="$router.back()" />
    <div class="content" v-if="st">
      <div class="status">{{ roomStatusLabel(st.status) }} · Rondas: {{ st.rounds }}</div>
      <div class="entries">
        <div v-for="e in st.entries" :key="e.member_id" class="entry">
          <span>Jugador {{ e.member_id }}</span>
          <b>{{ mxMoney(e.total_cents) }}</b>
        </div>
      </div>
      <div class="winner" v-if="st.status === 'settled'">🏆 Ganador: Jugador {{ st.winner_member_id }}</div>
      <div class="drops" v-for="e in st.entries" :key="'d' + e.member_id">
        <h4>Jugador {{ e.member_id }}</h4>
        <div v-for="(d, i) in e.drops" :key="i" class="drop">R{{ d.round }} · {{ d.itemId }} · {{ mxMoney(d.valueUsd) }}</div>
      </div>
      <van-button block plain type="primary" class="mt" @click="refresh">Actualizar</van-button>
    </div>
    <van-loading v-else class="ld" />
  </div>
</template>

<script>
// 对战房间（任务卡 K07）：状态/逐轮 drops/胜者
import api from '../../utils/api'
import { roomStatusLabel } from '../../utils/labels' // C5：房间状态内部值 → 本地化标签

export default {
  name: 'BattleRoom',
  data() { return { st: null } },
  async mounted() { this.refresh() },
  methods: {
    async refresh() {
      try {
        const r = await api.get(`/battle/${this.$route.params.roomId}`)
        this.st = r.data
      } catch (e) { /* interceptor */ }
    },
    // Options API 须包进 methods 才能在模板里调用（简写属性写法 h5-ref-check 不识别）
    roomStatusLabel(status) { return roomStatusLabel(status) },
  },
}
</script>

<style scoped>
.content { padding: 14px; }
.status { text-align: center; font-weight: 700; color: var(--text-secondary); margin-bottom: 10px; }
.entries { display: flex; gap: 10px; margin-bottom: 12px; }
.entry { flex: 1; background: var(--bg-card-solid); border-radius: 10px; padding: 12px; text-align: center; }
.entry span { display: block; }
.entry b { display: block; margin-top: 4px; }
.winner { background: #fff7e6; color: #b45309; border-radius: 10px; padding: 12px; text-align: center; font-weight: 800; margin-bottom: 12px; }
.drop { font-size: 13px; color: var(--text-secondary); padding: 4px 0; }
.mt { margin-top: 12px; }
.ld { text-align: center; padding: 40px; }
</style>
