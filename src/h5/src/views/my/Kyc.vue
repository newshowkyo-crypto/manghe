<template>
  <div class="kyc-page">
    <van-nav-bar :title="$t('kyc.title')" left-arrow @click-left="$router.back()" />
    <div v-if="loading" />
    <div v-else-if="status === 'pending'" class="state">{{ $t('kyc.pending') }}</div>
    <div v-else-if="status === 'approved'" class="state">{{ $t('kyc.approved') }}</div>
    <div v-else class="form">
      <p v-if="status === 'rejected'">{{ $t('kyc.rejected') }}: {{ reason }}</p>
      <van-cell-group inset>
        <van-field v-model="fullName" :label="$t('kyc.name')" />
        <van-cell :title="$t('kyc.doc')"><template #value><select v-model="docType"><option value="INE">INE</option><option value="PASSPORT">Pasaporte</option><option value="RESIDENCE">Residencia</option></select></template></van-cell>
        <van-field :label="$t('kyc.image')"><template #input><input type="file" accept="image/jpeg,image/png" @change="readImage" /></template></van-field>
      </van-cell-group>
      <van-button type="primary" block @click="submit">{{ status === 'rejected' ? $t('kyc.retry') : $t('kyc.submit') }}</van-button>
    </div>
  </div>
</template>
<script>
import api from '../../utils/api'
import { showToast } from 'vant'
export default {
  name: 'KycPage',
  data() { return { status: 'none', reason: '', fullName: '', docType: 'INE', imageBase64: '', loading: true } },
  async mounted() { try { const r = await api.get('/user/kyc'); Object.assign(this, { status: r.data.status, reason: r.data.reject_reason || '', fullName: r.data.full_name || '', docType: r.data.doc_type || 'INE' }) } catch (e) {} this.loading = false },
  methods: {
    readImage(e) { const file = e.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { this.imageBase64 = String(reader.result).split(',')[1] || '' }; reader.readAsDataURL(file) },
    async submit() { if (!this.fullName.trim() || !this.imageBase64) return showToast('Completa los datos y selecciona una imagen'); const r = await api.post('/user/kyc', { doc_type: this.docType, full_name: this.fullName.trim(), image_base64: this.imageBase64 }); if (r.code === 200) this.status = 'pending' }
  }
}
</script>
<style scoped>.kyc-page { min-height: 100vh; background: var(--bg-page); padding-bottom: 24px; }.form { padding: 16px; }.state { padding: 40px 20px; text-align: center; color: var(--text-primary); }button { margin-top: 16px; }</style>
