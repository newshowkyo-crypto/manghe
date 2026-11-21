<!-- 原版页面路径: /pages/my/complaint/policy -->
<template>
  <div class="complaint-policy">
    <van-nav-bar :title="$t('ComplaintPolicy.title')" left-arrow @click-left="$router.back()" />

    <div class="policy-content">
      <div class="policy-card">
        <h3>{{ $t('ComplaintPolicy.section_scope') }}</h3>
        <p>{{ $t('ComplaintPolicy.scope_desc') }}</p>
        <ul>
          <li>{{ $t('ComplaintPolicy.scope_1') }}</li>
          <li>{{ $t('ComplaintPolicy.scope_2') }}</li>
          <li>{{ $t('ComplaintPolicy.scope_3') }}</li>
          <li>{{ $t('ComplaintPolicy.scope_4') }}</li>
        </ul>
      </div>

      <div class="policy-card">
        <h3>{{ $t('ComplaintPolicy.section_process') }}</h3>
        <p>{{ $t('ComplaintPolicy.process_1') }}</p>
        <p>{{ $t('ComplaintPolicy.process_2') }}</p>
        <p>{{ $t('ComplaintPolicy.process_3') }}</p>
        <p>{{ $t('ComplaintPolicy.process_4') }}</p>
        <p>{{ $t('ComplaintPolicy.process_5') }}</p>
      </div>

      <div class="policy-card">
        <h3>{{ $t('ComplaintPolicy.section_time') }}</h3>
        <ul>
          <li>{{ $t('ComplaintPolicy.time_1') }}</li>
          <li>{{ $t('ComplaintPolicy.time_2') }}</li>
          <li>{{ $t('ComplaintPolicy.time_3') }}</li>
        </ul>
      </div>

      <div class="policy-card">
        <h3>{{ $t('ComplaintPolicy.section_notice') }}</h3>
        <ul>
          <li>{{ $t('ComplaintPolicy.notice_1') }}</li>
          <li>{{ $t('ComplaintPolicy.notice_2') }}</li>
          <li>{{ $t('ComplaintPolicy.notice_3') }}</li>
          <li>{{ $t('ComplaintPolicy.notice_4') }}</li>
        </ul>
      </div>

      <div class="policy-card">
        <h3>{{ $t('ComplaintPolicy.section_contact') }}</h3>
        <p>{{ $t('ComplaintPolicy.contact_desc') }}</p>
        <van-button type="primary" round block @click="contactService">
          {{ $t('ComplaintPolicy.contact_btn') }}
        </van-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import originalApi from '../../../utils/originalApi'

const { t } = useI18n()

const contactService = () => {
  showToast(t('ComplaintPolicy.contact_tip'))
}
</script>

<style scoped>
.complaint-policy {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.policy-content { padding: 12px; }
.policy-card {
  padding: 16px;
  margin-bottom: 10px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.policy-card h3 {
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin: 0 0 10px;
}
.policy-card p {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.6;
  margin: 0 0 8px;
}
.policy-card ul {
  padding-left: 20px;
  margin: 0;
}
.policy-card li {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  margin-bottom: 4px;
}
.policy-card .van-button {
  margin-top: 12px;
}
</style>
