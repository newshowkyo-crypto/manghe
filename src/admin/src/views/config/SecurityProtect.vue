<template>
  <div class="security-protect-config">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- 签名Configuration -->
      <el-tab-pane label="SignatureNameConfiguration" name="signature">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">OperationMode</el-divider>
          <el-form-item label="OperationMode">
            <el-radio-group v-model="config.observe_mode">
              <el-radio :label="0">Close</el-radio>
              <el-radio :label="1">Enable</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="EnabledSignatureName">
            <el-switch v-model="config.sign_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="SignatureNameSecret Key">
            <el-input v-model="config.sign_secret" type="password" placeholder="SignatureNameSecret Key" show-password />
          </el-form-item>
          <el-form-item label="TimeTolerance">
            <el-input v-model="config.sign_timestamp_tolerance" placeholder="TimeTolerance（seconds）" />
          </el-form-item>
          <el-form-item label="NonceHasValidity">
            <el-input v-model="config.sign_nonce_ttl" placeholder="NonceHasValidity（seconds）" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Rate限制 -->
      <el-tab-pane label="Rate Limiting" name="rate">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Rate LimitingConfiguration</el-divider>
          <el-form-item label="EnabledRate Control">
            <el-switch v-model="config.rate_limit_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="SingleIPWindow">
            <el-input v-model="config.rate_ip_window" placeholder="SingleIPWindow（seconds）" />
          </el-form-item>
          <el-form-item label="SingleIPLimit">
            <el-input v-model="config.rate_ip_limit" placeholder="SingleIPLimitTimes" />
          </el-form-item>
          <el-form-item label="SingleUserWindow">
            <el-input v-model="config.rate_uid_window" placeholder="SingleUserWindow（seconds）" />
          </el-form-item>
          <el-form-item label="SingleUserLimit">
            <el-input v-model="config.rate_uid_limit" placeholder="SingleUserLimitTimes" />
          </el-form-item>
          <el-form-item label="Payment Rate Window">
            <el-input v-model="config.rate_pay_window" placeholder="Payment Rate Window（seconds）" />
          </el-form-item>
          <el-form-item label="Payment Rate Limit">
            <el-input v-model="config.rate_pay_limit" placeholder="Payment Rate LimitTimes" />
          </el-form-item>
          <el-form-item label="Open Box Rate Window">
            <el-input v-model="config.rate_open_window" placeholder="Open Box Rate Window（seconds）" />
          </el-form-item>
          <el-form-item label="Open Box Rate Limit">
            <el-input v-model="config.rate_open_limit" placeholder="Open Box Rate LimitTimes" />
          </el-form-item>
          <el-form-item label="New User Judgment Hours">
            <el-input v-model="config.new_user_hours" placeholder="New User Judgment Hours（hours）" />
          </el-form-item>
          <el-form-item label="New User Payment Limit">
            <el-input v-model="config.new_user_pay_limit" placeholder="New User Payment LimitTimes" />
          </el-form-item>
          <el-form-item label="New User Open Box Limit">
            <el-input v-model="config.new_user_open_limit" placeholder="New User Open Box LimitTimes" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- 风控Configuration -->
      <el-tab-pane label="Risk ControlConfiguration" name="risk">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Risk ControlConfiguration</el-divider>
          <el-form-item label="EnabledRisk Control">
            <el-switch v-model="config.payment_risk_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Risk ControlMode">
            <el-radio-group v-model="config.payment_risk_observe_mode">
              <el-radio :label="0">Close</el-radio>
              <el-radio :label="1">Enable</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Review Score">
            <el-input v-model="config.payment_risk_review_score" placeholder="Review Score" />
          </el-form-item>
          <el-form-item label="Intercept Score">
            <el-input v-model="config.payment_risk_block_score" placeholder="Intercept Score" />
          </el-form-item>
          <el-form-item label="Chargeback Score">
            <el-input v-model="config.payment_risk_prior_chargeback_score" placeholder="Chargeback Score" />
          </el-form-item>
          <el-form-item label="High Amount Threshold">
            <el-input v-model="config.payment_risk_high_amount" placeholder="High Amount Threshold" />
          </el-form-item>
          <el-form-item label="NewUserHours">
            <el-input v-model="config.payment_risk_new_user_hours" placeholder="NewUserHours（hours）" />
          </el-form-item>
          <el-form-item label="New UserAmount">
            <el-input v-model="config.payment_risk_new_user_amount" placeholder="New UserAmount" />
          </el-form-item>
          <el-form-item label="StatisticsWindow">
            <el-input v-model="config.payment_risk_velocity_window" placeholder="StatisticsWindow（seconds）" />
          </el-form-item>
          <el-form-item label="OrderTimes">
            <el-input v-model="config.payment_risk_velocity_count" placeholder="OrderTimes" />
          </el-form-item>
          <el-form-item label="TotalAmount">
            <el-input v-model="config.payment_risk_velocity_amount" placeholder="TotalAmount" />
          </el-form-item>
          <el-form-item label="EnabledCircuit Breaker">
            <el-switch v-model="config.circuit_breaker_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="LargePrizeLevel">
            <el-input v-model="config.circuit_prize_levels" placeholder="LargePrizeLevel（comma separated）" />
          </el-form-item>
          <el-form-item label="30MinutesThreshold">
            <el-input v-model="config.circuit_prize_count_30min" placeholder="30MinutesThreshold" />
          </el-form-item>
          <el-form-item label="24hoursThreshold">
            <el-input v-model="config.circuit_prize_count_24h" placeholder="24hoursThreshold" />
          </el-form-item>
          <el-form-item label="AutomaticFreeze">
            <el-switch v-model="config.circuit_auto_freeze" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="ConsumptionAlert">
            <el-input v-model="config.circuit_spend_alert_amount" placeholder="ConsumptionAlertAmount" />
          </el-form-item>
          <el-form-item label="UIDWhiteNameSingle">
            <el-input v-model="config.whitelist_uids" type="textarea" placeholder="UIDWhiteNameSingle（comma separated）" />
          </el-form-item>
          <el-form-item label="IPWhiteNameSingle">
            <el-input v-model="config.whitelist_ips" type="textarea" placeholder="IPWhiteNameSingle（comma separated）" />
          </el-form-item>
        </el-form>
      </el-tab-pane>
    </el-tabs>

    <div class="form-actions">
      <el-button type="primary" @click="handleSave" :loading="saving">SaveConfiguration</el-button>
      <el-button @click="handleReset">Reset</el-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../../utils/api'

const activeTab = ref('signature')
const saving = ref(false)

const config = ref({
  // 签名Configuration
  observe_mode: 0,
  sign_enabled: 0,
  sign_secret: '',
  sign_timestamp_tolerance: '',
  sign_nonce_ttl: '',
  // Rate限制
  rate_limit_enabled: 0,
  rate_ip_window: '',
  rate_ip_limit: '',
  rate_uid_window: '',
  rate_uid_limit: '',
  rate_pay_window: '',
  rate_pay_limit: '',
  rate_open_window: '',
  rate_open_limit: '',
  new_user_hours: '',
  new_user_pay_limit: '',
  new_user_open_limit: '',
  // 风控Configuration
  payment_risk_enabled: 0,
  payment_risk_observe_mode: 0,
  payment_risk_review_score: '',
  payment_risk_block_score: '',
  payment_risk_prior_chargeback_score: '',
  payment_risk_high_amount: '',
  payment_risk_new_user_hours: '',
  payment_risk_new_user_amount: '',
  payment_risk_velocity_window: '',
  payment_risk_velocity_count: '',
  payment_risk_velocity_amount: '',
  circuit_breaker_enabled: 0,
  circuit_prize_levels: '',
  circuit_prize_count_30min: '',
  circuit_prize_count_24h: '',
  circuit_auto_freeze: 0,
  circuit_spend_alert_amount: '',
  whitelist_uids: '',
  whitelist_ips: '',
})

onMounted(async () => {
  try {
    const res = await api.get('/config/security_protect')
    if (res.code === 200 && res.data) {
      Object.keys(config.value).forEach(key => {
        if (res.data[key] !== undefined) {
          config.value[key] = res.data[key]
        }
      })
    }
  } catch (e) {
    console.error('LoadingConfigurationFailed:', e)
  }
})

const handleSave = async () => {
  saving.value = true
  try {
    const res = await api.post('/config/security_protect', config.value)
    if (res.code === 200) {
      ElMessage.success('ConfigurationSaveSuccess')
    } else {
      ElMessage.error(res.msg || 'SaveFailed')
    }
  } catch (e) {
    ElMessage.error('SaveFailed: ' + e.message)
  } finally {
    saving.value = false
  }
}

const handleReset = () => {
  onMounted()
}
</script>

<style scoped>
.security-protect-config {
  padding: 20px;
}

.config-form {
  max-width: 800px;
}

.form-actions {
  margin-top: 20px;
  padding: 20px;
  text-align: center;
}

:deep(.el-divider__text) {
  font-size: 14px;
  font-weight: 600;
  color: #409eff;
}
</style>
