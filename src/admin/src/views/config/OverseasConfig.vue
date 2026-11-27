<template>
  <div class="overseas-config">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- 站点Configuration -->
      <el-tab-pane label="SiteConfiguration" name="site">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">SiteMode</el-divider>
          <el-form-item label="SiteMode">
            <el-select v-model="config.site_mode" placeholder="Select SiteMode" style="width: 300px">
              <el-option label="MultiSite" value="multi" />
              <el-option label="SingleSite" value="single" />
            </el-select>
          </el-form-item>
          <el-form-item label="DefaultLanguage">
            <el-input v-model="config.default_locale" placeholder="DefaultLanguage" />
          </el-form-item>
          <el-form-item label="SupportedLanguage">
            <el-input v-model="config.supported_locales" placeholder="SupportedLanguage（comma separated）" />
          </el-form-item>
          <el-form-item label="DefaultCurrency">
            <el-input v-model="config.default_currency" placeholder="DefaultCurrency" />
          </el-form-item>
          <el-form-item label="SupportedCurrency">
            <el-input v-model="config.supported_currencies" placeholder="SupportedCurrency（comma separated）" />
          </el-form-item>
          <el-form-item label="CurrencySymbol">
            <el-input v-model="config.currency_symbol" placeholder="CurrencySymbol" />
          </el-form-item>
          <el-form-item label="Country Code">
            <el-input v-model="config.country_code" placeholder="Country Code" />
          </el-form-item>
          <el-form-item label="Country">
            <el-input v-model="config.country" placeholder="Country" />
          </el-form-item>
          <el-form-item label="Timezone">
            <el-input v-model="config.timezone" placeholder="Timezone" />
          </el-form-item>
          <el-form-item label="PaymentMethod">
            <el-input v-model="config.payment_methods" placeholder="PaymentMethod（comma separated）" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Payment开关 -->
      <el-tab-pane label="PaymentSwitch" name="payment">
        <el-alert type="warning" :closable="false" style="margin-bottom: 16px">
          <template #title>
            <strong>Aviso:</strong> los siguientes canales de pago <strong>no están implementados</strong>. El sistema solo usa los canales MX (SPEI/OXXO vía proveedor).
            Stripe, PayPal y otros solo se guardan en la base de datos; el servidor no los lee ni los usa.
            No registres credenciales de producción aquí.
          </template>
        </el-alert>
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Canales de pago (sin implementar)</el-divider>
          <el-form-item label="PaymentSwitch">
            <el-switch v-model="config.payment_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="StripeSecret Key">
            <el-input v-model="config.stripe_secret_key" type="password" placeholder="StripeSecret Key" show-password />
          </el-form-item>
          <el-form-item label="WebhookSecret Key">
            <el-input v-model="config.stripe_webhook_secret" type="password" placeholder="WebhookSecret Key" show-password />
          </el-form-item>
          <el-form-item label="StripeCurrency">
            <el-input v-model="config.stripe_currency" placeholder="StripeCurrency" />
          </el-form-item>
          <el-form-item label="SuccessRedirect">
            <el-input v-model="config.stripe_success_url" placeholder="SuccessRedirectURL" />
          </el-form-item>
          <el-form-item label="CancelRedirect">
            <el-input v-model="config.stripe_cancel_url" placeholder="CancelRedirectURL" />
          </el-form-item>
          <el-form-item label="PayPal Client ID">
            <el-input v-model="config.paypal_client_id" placeholder="PayPal Client ID" />
          </el-form-item>
          <el-form-item label="PayPal Secret">
            <el-input v-model="config.paypal_client_secret" type="password" placeholder="PayPal Secret" show-password />
          </el-form-item>
          <el-form-item label="PayPalEnvironment">
            <el-select v-model="config.paypal_env" placeholder="PayPalEnvironment" style="width: 300px">
              <el-option label="Sandbox" value="sandbox" />
              <el-option label="Production" value="live" />
            </el-select>
          </el-form-item>
          <el-form-item label="PayPalCurrency">
            <el-input v-model="config.paypal_currency" placeholder="PayPalCurrency" />
          </el-form-item>
          <el-form-item label="PayPal H5DomainName">
            <el-input v-model="config.paypal_h5_url" placeholder="PayPal H5DomainName" />
          </el-form-item>
          <el-form-item label="PayPalSuccessRedirect">
            <el-input v-model="config.paypal_success_url" placeholder="PayPalSuccessRedirect" />
          </el-form-item>
          <el-form-item label="PayPalCancelRedirect">
            <el-input v-model="config.paypal_cancel_url" placeholder="PayPalCancelRedirect" />
          </el-form-item>
          <el-form-item label="Mock Payment">
            <el-switch v-model="config.payment_mock_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Mock Secret">
            <el-input v-model="config.payment_mock_secret" type="password" placeholder="Mock Secret" show-password />
          </el-form-item>
          <el-form-item label="Google Client ID">
            <el-input v-model="config.google_client_id" placeholder="Google Client ID" />
          </el-form-item>
          <el-form-item label="Google Secret">
            <el-input v-model="config.google_client_secret" type="password" placeholder="Google Secret" show-password />
          </el-form-item>
          <el-form-item label="Google Redirect URI">
            <el-input v-model="config.google_redirect_uri" placeholder="Google Redirect URI" />
          </el-form-item>
          <el-form-item label="PayPal Webhook ID">
            <el-input v-model="config.paypal_webhook_id" placeholder="PayPal Webhook ID" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Login方式 -->
      <el-tab-pane label="LoginMethod" name="login">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">LoginMethodConfiguration</el-divider>
          <el-form-item label="EmailLogin">
            <el-switch v-model="config.email_login_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="GoogleLogin">
            <el-switch v-model="config.google_login_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AppleLogin">
            <el-switch v-model="config.apple_login_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="PhoneLogin">
            <el-switch v-model="config.phone_login_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="WeChat Login">
            <el-switch v-model="config.wechat_login_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Address Mode">
            <el-select v-model="config.address_mode" placeholder="Address Mode" style="width: 300px">
              <el-option label="Detailed Address" value="detail" />
              <el-option label="Simplified" value="simple" />
            </el-select>
          </el-form-item>
          <el-form-item label="DefaultCountry Code">
            <el-input v-model="config.address_default_country_code" placeholder="DefaultCountry Code" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- 合规Configuration -->
      <el-tab-pane label="ComplianceConfiguration" name="compliance">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">ComplianceSwitch</el-divider>
          <el-form-item label="TotalSwitch">
            <el-switch v-model="config.compliance_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="GA Measurement ID">
            <el-input v-model="config.google_analytics_id" placeholder="GA Measurement ID" />
          </el-form-item>
          <el-form-item label="Meta Pixel ID">
            <el-input v-model="config.meta_pixel_id" placeholder="Meta Pixel ID" />
          </el-form-item>
          <el-form-item label="TikTok Pixel ID">
            <el-input v-model="config.tiktok_pixel_id" placeholder="TikTok Pixel ID" />
          </el-form-item>
          <el-form-item label="ComplianceSwitch">
            <el-switch v-model="config.compliance_switch" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Feature Switch">
            <el-switch v-model="config.feature_switch" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="DisabledCountry">
            <el-input v-model="config.blocked_country_codes" placeholder="Disabled Country Codes（comma separated）" />
          </el-form-item>
          <el-form-item label="View Only Country">
            <el-input v-model="config.view_only_country_codes" placeholder="View Only CountryCodes（comma separated）" />
          </el-form-item>
          <el-form-item label="Restricted Country">
            <el-input v-model="config.restricted_country_codes" placeholder="Restricted CountryCodes（comma separated）" />
          </el-form-item>
          <el-form-item label="Minimum Age">
            <el-input v-model="config.min_age" placeholder="Minimum Age" />
          </el-form-item>
          <el-form-item label="AgeTip">
            <el-input v-model="config.age_gate_notice_text" placeholder="AgeTip" />
          </el-form-item>
          <el-form-item label="AgeTipEnglish">
            <el-input v-model="config.age_gate_notice_text_en" placeholder="AgeTipEnglish" />
          </el-form-item>
          <el-form-item label="AgeTipSpanish">
            <el-input v-model="config.age_gate_notice_text_es" placeholder="AgeTipSpanish" />
          </el-form-item>
          <el-form-item label="Age Modal">
            <el-switch v-model="config.age_gate_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Age Modal English">
            <el-input v-model="config.age_gate_modal_text_en" type="textarea" placeholder="Age Modal English" />
          </el-form-item>
          <el-form-item label="Age Modal Spanish">
            <el-input v-model="config.age_gate_modal_text_es" type="textarea" placeholder="Age Modal Spanish" />
          </el-form-item>
          <el-form-item label="RiskTip">
            <el-switch v-model="config.loot_box_notice_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="RiskTipEnglish">
            <el-input v-model="config.loot_box_notice_text_en" type="textarea" placeholder="RiskTipEnglish" />
          </el-form-item>
          <el-form-item label="RiskTipSpanish">
            <el-input v-model="config.loot_box_notice_text_es" type="textarea" placeholder="RiskTipSpanish" />
          </el-form-item>
          <el-form-item label="Probability Notice">
            <el-switch v-model="config.show_probability" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Probability Notice English">
            <el-input v-model="config.probability_notice_text_en" type="textarea" placeholder="Probability Notice English" />
          </el-form-item>
          <el-form-item label="Probability Notice Spanish">
            <el-input v-model="config.probability_notice_text_es" type="textarea" placeholder="Probability Notice Spanish" />
          </el-form-item>
          <el-form-item label="Pre-purchaseAgeConfirm">
            <el-switch v-model="config.require_age_confirm_before_purchase" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="PurchaseConfirm">
            <el-switch v-model="config.require_purchase_confirm" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="PaymentConfirmText">
            <el-input v-model="config.purchase_confirm_text" placeholder="PaymentConfirmText" />
          </el-form-item>
          <el-form-item label="PaymentConfirmEnglish">
            <el-input v-model="config.purchase_confirm_text_en" placeholder="PaymentConfirmEnglish" />
          </el-form-item>
          <el-form-item label="PaymentConfirmSpanish">
            <el-input v-model="config.purchase_confirm_text_es" placeholder="PaymentConfirmSpanish" />
          </el-form-item>
          <el-form-item label="PaymentAgreementKey">
            <el-input v-model="config.payment_agreement_keyword" placeholder="PaymentAgreementKey" />
          </el-form-item>
          <el-form-item label="Gameplay AgreementKey">
            <el-input v-model="config.play_rule_keyword" placeholder="Gameplay AgreementKey" />
          </el-form-item>
          <el-form-item label="RechargeAgreementKey">
            <el-input v-model="config.recharge_agreement_keyword" placeholder="RechargeAgreementKey" />
          </el-form-item>
          <el-form-item label="AllowBlind BoxPurchase">
            <el-switch v-model="config.allow_blind_box_purchase" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AllowBalanceRecharge">
            <el-switch v-model="config.allow_balance_recharge" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AllowCoupon">
            <el-switch v-model="config.allow_coupon" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AllowPrizeRedeem">
            <el-switch v-model="config.allow_prize_exchange" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AllowTransfer">
            <el-switch v-model="config.allow_gift_transfer" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="AllowInvitePleaseCommission">
            <el-switch v-model="config.allow_invite_commission" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Age Modal">
            <el-input v-model="config.age_gate_modal_text" type="textarea" placeholder="Age Modal" />
          </el-form-item>
          <el-form-item label="RiskTip">
            <el-input v-model="config.loot_box_notice_text" type="textarea" placeholder="RiskTip" />
          </el-form-item>
          <el-form-item label="Probability Notice">
            <el-input v-model="config.probability_notice_text" type="textarea" placeholder="Probability Notice" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- 跟踪Configuration -->
      <el-tab-pane label="TrackingConfiguration" name="tracking">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">TrackingandStatistics</el-divider>
          <el-form-item label="EnabledTracking">
            <el-switch v-model="config.tracking_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Google Analytics">
            <el-switch v-model="config.google_analytics_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Meta Pixel">
            <el-switch v-model="config.meta_pixel_enabled" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="TikTok Pixel">
            <el-switch v-model="config.tiktok_pixel_enabled" :active-value="1" :inactive-value="0" />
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

const activeTab = ref('site')
const saving = ref(false)

const config = ref({
  // 站点Configuration
  site_mode: 'multi',
  default_locale: '',
  supported_locales: '',
  default_currency: '',
  supported_currencies: '',
  currency_symbol: '',
  country_code: '',
  country: '',
  timezone: '',
  payment_methods: '',
  // Payment开关
  payment_enabled: 0,
  stripe_secret_key: '',
  stripe_webhook_secret: '',
  stripe_currency: '',
  stripe_success_url: '',
  stripe_cancel_url: '',
  paypal_client_id: '',
  paypal_client_secret: '',
  paypal_env: 'sandbox',
  paypal_currency: '',
  paypal_h5_url: '',
  paypal_success_url: '',
  paypal_cancel_url: '',
  payment_mock_enabled: 0,
  payment_mock_secret: '',
  google_client_id: '',
  google_client_secret: '',
  google_redirect_uri: '',
  paypal_webhook_id: '',
  // Login方式
  email_login_enabled: 0,
  google_login_enabled: 0,
  apple_login_enabled: 0,
  phone_login_enabled: 0,
  wechat_login_enabled: 0,
  address_mode: 'detail',
  address_default_country_code: '',
  // 合规Configuration
  compliance_enabled: 0,
  google_analytics_id: '',
  meta_pixel_id: '',
  tiktok_pixel_id: '',
  compliance_switch: 0,
  feature_switch: 0,
  blocked_country_codes: '',
  view_only_country_codes: '',
  restricted_country_codes: '',
  min_age: '',
  age_gate_notice_text: '',
  age_gate_notice_text_en: '',
  age_gate_notice_text_es: '',
  age_gate_enabled: 0,
  age_gate_modal_text: '',
  age_gate_modal_text_en: '',
  age_gate_modal_text_es: '',
  loot_box_notice_enabled: 0,
  loot_box_notice_text: '',
  loot_box_notice_text_en: '',
  loot_box_notice_text_es: '',
  show_probability: 0,
  probability_notice_text: '',
  probability_notice_text_en: '',
  probability_notice_text_es: '',
  require_age_confirm_before_purchase: 0,
  require_purchase_confirm: 0,
  purchase_confirm_text: '',
  purchase_confirm_text_en: '',
  purchase_confirm_text_es: '',
  payment_agreement_keyword: '',
  play_rule_keyword: '',
  recharge_agreement_keyword: '',
  allow_blind_box_purchase: 1,
  allow_balance_recharge: 1,
  allow_coupon: 1,
  allow_prize_exchange: 1,
  allow_gift_transfer: 1,
  allow_invite_commission: 1,
  // 跟踪Configuration
  tracking_enabled: 0,
  google_analytics_enabled: 0,
  meta_pixel_enabled: 0,
  tiktok_pixel_enabled: 0,
})

onMounted(async () => {
  try {
    const res = await api.get('/config/overseas')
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
    const res = await api.post('/config/overseas', config.value)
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
.overseas-config {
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
