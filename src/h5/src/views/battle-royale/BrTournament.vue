<template>
  <div class="trn-page">
    <van-nav-bar :title="$t('nav.br_tournament')" left-arrow @click-left="$router.back()" />
    <div class="content">
      <div class="hero">
        <div class="badge">🏆 CAMPEÓN DE LA SEMANA</div>
        <div class="champ" v-if="champ">Jugador {{ champ.member_id }}</div>
        <div class="next">{{ $t('trn.next') }}: {{ info.next }}</div>
      </div>
      <van-button type="primary" block :disabled="enrolled || !info.window_active" :loading="loading" @click="enroll">
        {{ enrolled ? 'Ya inscrito esta semana' : (info.window_active ? 'INSCRIBIRME (16 plazas)' : 'Sábado 20:00') }}
      </van-button>
      <p class="note">Torneo por eliminación · Premio: Hero Car + Campeón de la Semana</p>
    </div>
  </div>
</template>

<script>
// 周末生存赛页（任务卡 K17 / M22-E）
import api, { userFacingMsg } from '../../utils/api'
import { showToast } from 'vant'

export default {
  name: 'BrTournament',
  data() { return { info: {}, enrolled: false, loading: false, champ: null } },
  async mounted() {
    // 接口需登录：游客不发请求（原为发请求拿 401）；赛制说明对游客可见，点「报名」时由拦截器引导登录
    if (!localStorage.getItem('token')) return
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
        } else showToast(userFacingMsg(r.msg, 'common.operation_fail'))
      } catch (e) { /* interceptor */ }
      this.loading = false
    },
  },
}
</script>

<style scoped>
.trn-page { min-height: 100vh; background: var(--bg-page); }
.content { padding: 14px; }
.hero { background: var(--c-solid-warning); color: #fff; border-radius: 14px; padding: 20px; text-align: center; margin-bottom: 14px; }
.badge { font-size: 12px; letter-spacing: 1px; }
.champ { font-size: 22px; font-weight: 900; margin: 8px 0; }
.next { font-size: 13px; }
.note { font-size: 12px; color: var(--text-secondary); margin-top: 10px; }
</style>
