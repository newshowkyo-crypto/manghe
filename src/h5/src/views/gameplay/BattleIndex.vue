<template>
  <div class="bt-index">
    <van-nav-bar :title="$t('nav.battle_index')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="card">
        <h3>⚔️ Crear batalla</h3>
        <div class="counts">
          <button type="button" :aria-pressed="rounds === n" v-for="n in [1, 3, 4]" :key="n" class="cnt" :class="{ active: rounds === n }" @click="rounds = n">×{{ n }}</button>
        </div>
        <van-button type="primary" block :loading="loading" @click="create">Crear sala</van-button>
      </div>
      <div class="card">
        <h3>🚪 Unirse a una sala</h3>
        <van-field v-model="roomId" placeholder="Room ID" />
        <van-button type="primary" block class="mt" :loading="joining" @click="join">Unirse</van-button>
      </div>
    </div>
  </div>
</template>

<script>
// Battles 大厅（任务卡 K07 / primedrop 屏 05 语义）
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'BattleIndex',
  data() { return { rounds: 3, roomId: '', loading: false, joining: false } },
  methods: {
    async create() {
      this.loading = true
      try {
        const r = await api.post('/battle/create', { box_id: 8001, rounds: this.rounds })
        if (r.code === 200) {
          showToast('Sala creada: ' + r.data.room_id)
          this.$router.push('/battle/' + r.data.room_id)
        } else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
    async join() {
      this.joining = true
      try {
        const r = await api.post('/battle/join', { room_id: this.roomId.trim() })
        if (r.code === 200) this.$router.push('/battle/' + this.roomId.trim())
        else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.joining = false
    },
  },
}
</script>

<style scoped>
.content { padding: 14px; display: grid; gap: 14px; }
.card { background: var(--bg-card-solid); border-radius: 12px; padding: 14px; }
.card h3 { margin: 0 0 10px; }
.counts { display: flex; gap: 8px; margin-bottom: 10px; }
.cnt { font: inherit; background: var(--bg-card-solid); color: var(--text-primary); flex: 1; text-align: center; border: 1px solid var(--border-color-strong); border-radius: 8px; padding: 10px 0; font-weight: 700; cursor: pointer; min-height: 44px; display: flex; align-items: center; justify-content: center; }
.cnt.active { border-color: var(--brand-primary-text); color: var(--brand-primary-text); background: var(--brand-primary-light); }
.mt { margin-top: 10px; }
</style>
