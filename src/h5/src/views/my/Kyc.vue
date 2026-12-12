<template>
  <div class="kyc-page">
    <van-nav-bar :title="$t('kyc.title')" left-arrow @click-left="$router.back()" />
    <div v-if="loading" class="state" role="status">{{ $t('common.loading') }}</div>
    <div v-else-if="status === 'pending'" class="state" role="status">{{ $t('kyc.pending') }}</div>
    <div v-else-if="status === 'approved'" class="state" role="status">{{ $t('kyc.approved') }}</div>
    <div v-else class="form">
      <p role="alert" v-if="status === 'rejected'">{{ $t('kyc.rejected') }}: {{ reason }}</p>
      <van-cell-group inset class="stacked">
        <van-field v-model="fullName" :label="$t('kyc.name')" />
        <van-cell :title="$t('kyc.doc')"><template #value><select v-model="docType" class="doc-select" :aria-label="$t('kyc.doc')"><option value="INE">INE</option><option value="PASSPORT">Pasaporte</option><option value="RESIDENCE">Residencia</option></select></template></van-cell>
        <van-field :label="$t('kyc.image')"><template #input><input type="file" accept="image/jpeg,image/png" class="doc-file" :aria-label="$t('kyc.image')" @change="readImage" /></template></van-field>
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
<style scoped>
.kyc-page { min-height: 100vh; background: var(--bg-page); padding-bottom: 24px; }
.form { padding: 16px; }
.stacked { margin: 0; }
.form p { line-height: 1.5; margin-bottom: 16px; color: var(--danger); overflow-wrap: anywhere; }
.state { margin: 16px; border-radius: 14px; background: var(--bg-card-solid); line-height: 1.6; padding: 32px 20px; text-align: center; color: var(--text-primary); }
button { margin-top: 16px; }
/* 标签放在控件上方：左侧标签列只有 6.2em，「Nombre completo」「Imagen de identificación」会被拆行、甚至在单词中间断开 */
.stacked :deep(.van-cell) { flex-wrap: wrap; }
.stacked :deep(.van-field__label),
.stacked :deep(.van-cell__title) { flex: 1 0 100%; width: auto; max-width: none; margin-bottom: 4px; }
.stacked :deep(.van-cell__value) { flex: 1 0 100%; text-align: left; }
/* 原生下拉框与文件选择框：此前高度只有 19px / 26px，触控区不足；下拉框字号 16px 起，避免 iOS 聚焦时自动放大页面 */
.doc-select { width: 100%; height: 44px; padding: 0 10px; font-size: 16px; color: var(--text-primary); background: var(--bg-card-solid); border: 1px solid var(--border-color-strong); border-radius: 8px; }
.doc-file { width: 100%; min-height: 44px; font-size: 14px; color: var(--text-primary); }
.doc-file::file-selector-button { height: 36px; margin-right: 10px; padding: 0 12px; font-size: 14px; color: var(--c-on-light); background: var(--brand-primary); border: none; border-radius: 8px; }
</style>
