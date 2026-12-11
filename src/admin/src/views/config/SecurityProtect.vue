<template>
  <div class="security-protect-config">
    <el-alert class="not-wired" type="warning" show-icon :closable="false"
      title="这一页的设置目前只会保存，不会生效"
      description="接口不读取这里的阈值；风控相关的设置请在「MX 风控」与「配置中心」里维护。" />
    <el-tabs v-model="activeTab" type="border-card">
      <!-- 签名Configuration -->
      <el-tab-pane label="签名配置" name="signature">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">运营模式</el-divider>
          <el-form-item label="运营模式">
            <el-radio-group v-model="config.observe_mode">
              <el-radio :label="0">关闭</el-radio>
              <el-radio :label="1">启用</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="启用的签名">
            <el-switch v-model="config.sign_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="签名密钥">
            <el-input v-model="config.sign_secret" type="password" placeholder="SignatureNameSecret Key" show-password />
          </el-form-item>
          <el-form-item label="时间容差">
            <el-input v-model="config.sign_timestamp_tolerance" placeholder="TimeTolerance（seconds）" />
          </el-form-item>
          <el-form-item label="Nonce 有效期">
            <el-input v-model="config.sign_nonce_ttl" placeholder="NonceHasValidity（seconds）" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Rate限制 -->
      <el-tab-pane label="限流" name="rate">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">限流配置</el-divider>
          <el-form-item label="启用限流">
            <el-switch v-model="config.rate_limit_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="单 IP 窗口（秒）">
            <el-input v-model="config.rate_ip_window" placeholder="SingleIPWindow（seconds）" />
          </el-form-item>
          <el-form-item label="单 IP 上限">
            <el-input v-model="config.rate_ip_limit" placeholder="SingleIPLimitTimes" />
          </el-form-item>
          <el-form-item label="单用户窗口（秒）">
            <el-input v-model="config.rate_uid_window" placeholder="SingleUserWindow（seconds）" />
          </el-form-item>
          <el-form-item label="单用户上限">
            <el-input v-model="config.rate_uid_limit" placeholder="SingleUserLimitTimes" />
          </el-form-item>
          <el-form-item label="支付费率窗口">
            <el-input v-model="config.rate_pay_window" placeholder="Payment Rate Window（seconds）" />
          </el-form-item>
          <el-form-item label="支付限流上限">
            <el-input v-model="config.rate_pay_limit" placeholder="Payment Rate LimitTimes" />
          </el-form-item>
          <el-form-item label="开盒限流窗口（秒）">
            <el-input v-model="config.rate_open_window" placeholder="Open Box Rate Window（seconds）" />
          </el-form-item>
          <el-form-item label="开盒限流上限">
            <el-input v-model="config.rate_open_limit" placeholder="Open Box Rate LimitTimes" />
          </el-form-item>
          <el-form-item label="新用户判定时长（小时）">
            <el-input v-model="config.new_user_hours" placeholder="New User Judgment Hours（hours）" />
          </el-form-item>
          <el-form-item label="新用户支付上限">
            <el-input v-model="config.new_user_pay_limit" placeholder="New User Payment LimitTimes" />
          </el-form-item>
          <el-form-item label="新用户开盒上限">
            <el-input v-model="config.new_user_open_limit" placeholder="New User Open Box LimitTimes" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- 风控Configuration -->
      <el-tab-pane label="风控配置" name="risk">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">风控配置</el-divider>
          <el-form-item label="启用风控">
            <el-switch v-model="config.payment_risk_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="风控模式">
            <el-radio-group v-model="config.payment_risk_observe_mode">
              <el-radio :label="0">关闭</el-radio>
              <el-radio :label="1">启用</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="复核评分">
            <el-input v-model="config.payment_risk_review_score" placeholder="Review Score" />
          </el-form-item>
          <el-form-item label="拦截评分">
            <el-input v-model="config.payment_risk_block_score" placeholder="Intercept Score" />
          </el-form-item>
          <el-form-item label="拒付评分">
            <el-input v-model="config.payment_risk_prior_chargeback_score" placeholder="Chargeback Score" />
          </el-form-item>
          <el-form-item label="大额阈值">
            <el-input v-model="config.payment_risk_high_amount" placeholder="大额阈值" />
          </el-form-item>
          <el-form-item label="新用户时长（小时）">
            <el-input v-model="config.payment_risk_new_user_hours" placeholder="NewUserHours（hours）" />
          </el-form-item>
          <el-form-item label="新用户金额">
            <el-input v-model="config.payment_risk_new_user_amount" placeholder="New UserAmount" />
          </el-form-item>
          <el-form-item label="统计窗口（秒）">
            <el-input v-model="config.payment_risk_velocity_window" placeholder="StatisticsWindow（seconds）" />
          </el-form-item>
          <el-form-item label="订单次数">
            <el-input v-model="config.payment_risk_velocity_count" placeholder="OrderTimes" />
          </el-form-item>
          <el-form-item label="总金额">
            <el-input v-model="config.payment_risk_velocity_amount" placeholder="TotalAmount" />
          </el-form-item>
          <el-form-item label="启用熔断">
            <el-switch v-model="config.circuit_breaker_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="大额奖品阈值">
            <el-input v-model="config.circuit_prize_levels" placeholder="LargePrizeLevel（comma separated）" />
          </el-form-item>
          <el-form-item label="30MinutesThreshold">
            <el-input v-model="config.circuit_prize_count_30min" placeholder="30MinutesThreshold" />
          </el-form-item>
          <el-form-item label="24hoursThreshold">
            <el-input v-model="config.circuit_prize_count_24h" placeholder="24hoursThreshold" />
          </el-form-item>
          <el-form-item label="自动冻结">
            <el-switch v-model="config.circuit_auto_freeze" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="消费告警">
            <el-input v-model="config.circuit_spend_alert_amount" placeholder="ConsumptionAlertAmount" />
          </el-form-item>
          <el-form-item label="UID 白名单（单个）">
            <el-input v-model="config.whitelist_uids" type="textarea" placeholder="UIDWhiteNameSingle（comma separated）" />
          </el-form-item>
          <el-form-item label="IP 白名单（单个）">
            <el-input v-model="config.whitelist_ips" type="textarea" placeholder="IPWhiteNameSingle（comma separated）" />
          </el-form-item>
        </el-form>
      </el-tab-pane>
    </el-tabs>

    <div class="form-actions">
      <el-button type="primary" @click="handleSave" :loading="saving">保存配置</el-button>
      <el-button @click="handleReset">重置</el-button>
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
    await api.post('/config/security_protect', config.value)
    ElMessage.success('已保存')
  } catch (e) {
    // 原因由请求层提示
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
.not-wired { margin-bottom: 16px; }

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
  color: var(--el-text-link);
}
</style>
