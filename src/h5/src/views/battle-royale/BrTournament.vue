<template>
  <div class="trn-page">
    <van-nav-bar title="Torneo de Supervivencia" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="hero">
        <div class="badge">🏆 CAMPEÓN DE LA SEMANA</div>
        <div class="champ" v-if="champ">Jugador {{ champ.member_id }}</div>
        <div class="next">{{ $t('trn.next') }}: {{ info.next }}</div>
      </div>
      <van-button type="danger" block :disabled="enrolled || !info.window_active" :loading="loading" @click="enroll">
        {{ enrolled ? 'Ya inscrito esta semana' : (info.window_active ? 'INSCRIBIRME (16 plazas)' : 'Sábado 20:00') }}
      </van-button>
      <p class="note">Torneo por eliminación · Premio: Hero Car + Campeón de la Semana</p>
    </div>
  </div>
</template>

<script>
// 周末生存赛页（任务卡 K17 / M22-E）
import api from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'BrTournament',
  data() { return { info: {}, enrolled: false, loading: false, champ: null } },
  async mounted() {
    try {
      const r = await api.get('/br/tournament')
      this.info = r.data
      this.champ = r.data.champion
    } catch (e) { /* interceptor */ }
  },
  methods: {
    async enroll() {
      this.loading = true
      try {
        const r = await api.post('/br/tournament/enroll', { box_id: 8001 })
        if (r.code === 200) {
          this.enrolled = true
          showToast('Sala: ' + r.data.room_id)
          this.$router.push('/br/' + r.data.room_id)
        } else showToast(r.msg)
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.content { padding: 14px; }
.hero { background: linear-gradient(160deg, #b45309, #f59e0b); color: #fff; border-radius: 14px; padding: 20px; text-align: center; margin-bottom: 14px; }
.badge { font-size: 12px; letter-spacing: 1px; opacity: .85; }
.champ { font-size: 22px; font-weight: 900; margin: 8px 0; }
.next { font-size: 13px; opacity: .9; }
.note { font-size: 12px; color: #999; margin-top: 10px; }
</style>
