<template>
  <div class="website-config">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- Basic Info -->
      <el-tab-pane label="Basic Info" name="basic">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">APP Info</el-divider>
          <el-form-item label="APPName">
            <el-input v-model="config.app_name" placeholder="APPName" />
          </el-form-item>
          <el-form-item label="APPEnglishName">
            <el-input v-model="config.app_name_en" placeholder="APPEnglishName" />
          </el-form-item>
          <el-form-item label="APP SpanishName">
            <el-input v-model="config.app_name_es" placeholder="APP SpanishName" />
          </el-form-item>
          <el-form-item label="SiteLogo">
            <el-input v-model="config.logo" placeholder="SiteLogo URL" />
          </el-form-item>
          <el-form-item label="UserDefaultAvatar">
            <el-input v-model="config.user_img" placeholder="UserDefaultAvatar URL" />
          </el-form-item>
          <el-form-item label="Background MusicExternal Link">
            <el-input v-model="config.bg_music_url" placeholder="Background MusicExternal Link" />
          </el-form-item>
          <el-form-item label="Customer ServiceQR Code">
            <el-input v-model="config.kefu_image" placeholder="Customer ServiceQR Code URL" />
          </el-form-item>

          <el-divider content-position="left">ShareConfiguration</el-divider>
          <el-form-item label="Scan CodeJoin GroupSwitch">
            <el-switch v-model="config.is_open_group_qrcode" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="Join GroupQR Code">
            <el-input v-model="config.group_qrcode" placeholder="Join GroupQR Code URL" />
          </el-form-item>
          <el-form-item label="ShareTitle">
            <el-input v-model="config.wx_share_title" placeholder="ShareTitle" />
          </el-form-item>
          <el-form-item label="ShareEnglishTitle">
            <el-input v-model="config.wx_share_title_en" placeholder="ShareEnglishTitle" />
          </el-form-item>
          <el-form-item label="ShareSpanishTitle">
            <el-input v-model="config.wx_share_title_es" placeholder="ShareSpanishTitle" />
          </el-form-item>
          <el-form-item label="ShareDescription">
            <el-input v-model="config.wx_share_desc" placeholder="ShareDescription" />
          </el-form-item>
          <el-form-item label="ShareEnglishDescription">
            <el-input v-model="config.wx_share_desc_en" placeholder="ShareEnglishDescription" />
          </el-form-item>
          <el-form-item label="ShareSpanishDescription">
            <el-input v-model="config.wx_share_desc_es" placeholder="ShareSpanishDescription" />
          </el-form-item>
          <el-form-item label="ShareThumbnail">
            <el-input v-model="config.wx_share_image" placeholder="ShareThumbnail URL" />
          </el-form-item>
          <el-form-item label="InvitePleaseBackground Icon">
            <el-input v-model="config.share_bg" placeholder="InvitePleaseBackground Icon URL" />
          </el-form-item>
          <el-form-item label="APP/Mini ProgramPromotionQR CodeBackground Icon">
            <el-input v-model="config.share_ewm_bg" placeholder="APP/Mini ProgramPromotionQR CodeBackground Icon URL" />
          </el-form-item>
          <el-form-item label="H5PromotionQR CodeBackground Icon">
            <el-input v-model="config.h5_share_ewm_bg" placeholder="H5PromotionQR CodeBackground Icon URL" />
          </el-form-item>
          <el-form-item label="MatchCardBackground Icon">
            <el-input v-model="config.matching_card_bg" placeholder="MatchCardBackground Icon URL" />
          </el-form-item>

          <el-divider content-position="left">LinkConfiguration</el-divider>
          <el-form-item label="H5SacrificeLink">
            <el-input v-model="config.h5_url" placeholder="H5SacrificeLink" />
          </el-form-item>
          <el-form-item label="H5PromotionLink">
            <el-input v-model="config.tg_h5_url" placeholder="H5PromotionLink" />
          </el-form-item>
          <el-form-item label="ICP Record Number">
            <el-input v-model="config.icp_record" placeholder="ICP Record Number" />
          </el-form-item>
          <el-form-item label="iOS Download URL">
            <el-input v-model="config.ios_down_url" placeholder="iOS Download URL" />
          </el-form-item>
          <el-form-item label="Android Download URL">
            <el-input v-model="config.android_down_url" placeholder="Android Download URL" />
          </el-form-item>

          <el-divider content-position="left">Icon Configuration</el-divider>
          <el-form-item label="CouponIcon">
            <el-input v-model="config.daily_coupon_icon" placeholder="CouponIcon URL" />
          </el-form-item>
          <el-form-item label="Blind BoxIcon">
            <el-input v-model="config.daily_box_icon" placeholder="Blind BoxIcon URL" />
          </el-form-item>
          <el-form-item label="BalanceIcon">
            <el-input v-model="config.daily_balance_icon" placeholder="BalanceIcon URL" />
          </el-form-item>

          <el-divider content-position="left">Mini ProgramConfiguration</el-divider>
          <el-form-item label="Old Mini Program ID">
            <el-input v-model="config.old_wxamp_appid" placeholder="Old Mini Program ID" />
          </el-form-item>
          <el-form-item label="Mini ProgramID">
            <el-input v-model="config.wxamp_appid" placeholder="Mini ProgramID" />
          </el-form-item>
          <el-form-item label="Mini ProgramSecret Key">
            <el-input v-model="config.wxamp_appkey" type="password" placeholder="Mini ProgramSecret Key" show-password />
          </el-form-item>
          <el-form-item label="Payment Merchant Number">
            <el-input v-model="config.wxamp_pay_appid" placeholder="Payment Merchant Number" />
          </el-form-item>
          <el-form-item label="PaymentSecret Key">
            <el-input v-model="config.wxamp_pay_appkey" type="password" placeholder="PaymentSecret Key" show-password />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- PaymentConfiguration -->
      <el-tab-pane label="PaymentConfiguration" name="payment">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Alipay Configuration</el-divider>
          <el-form-item label="App Alipay">
            <el-radio-group v-model="config.app_alipay_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="App Alipay 2">
            <el-radio-group v-model="config.app_alipay2_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Alipay App ID 1">
            <el-input v-model="config.app_alipay_appid" placeholder="Alipay App ID 1" />
          </el-form-item>
          <el-form-item label="AlipayPrivate Key 1">
            <el-input v-model="config.app_alipay_rsaPrivateKey" type="password" placeholder="AlipayPrivate Key 1" show-password />
          </el-form-item>
          <el-form-item label="AlipayPublic Key 1">
            <el-input v-model="config.app_alipay_rsaPublicKey" type="textarea" placeholder="AlipayPublic Key 1" />
          </el-form-item>
          <el-form-item label="Alipay App ID 2">
            <el-input v-model="config.app_alipay_appid2" placeholder="Alipay App ID 2" />
          </el-form-item>
          <el-form-item label="AlipayPrivate Key 2">
            <el-input v-model="config.app_alipay_rsaPrivateKey2" type="password" placeholder="AlipayPrivate Key 2" show-password />
          </el-form-item>
          <el-form-item label="AlipayPublic Key 2">
            <el-input v-model="config.app_alipay_rsaPublicKey2" type="textarea" placeholder="AlipayPublic Key 2" />
          </el-form-item>

          <el-divider content-position="left">WeChatPaymentConfiguration</el-divider>
          <el-form-item label="AppWeChat">
            <el-radio-group v-model="config.app_wxpay_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="WeChatMerchantID">
            <el-input v-model="config.app_wxpay_mchid" placeholder="WeChatMerchantID" />
          </el-form-item>
          <el-form-item label="WeChatMerchantKEY">
            <el-input v-model="config.app_wxpay_key" type="password" placeholder="WeChatMerchantKEY" show-password />
          </el-form-item>
          <el-form-item label="WeChatAppID">
            <el-input v-model="config.app_wxpay_appid" placeholder="WeChatAppID" />
          </el-form-item>
          <el-form-item label="WeChatAppKey">
            <el-input v-model="config.app_wxpay_appkey" type="password" placeholder="WeChatAppKey" show-password />
          </el-form-item>

          <el-divider content-position="left">WeChat OpenPlatform</el-divider>
          <el-form-item label="WeChat OpenPlatformID">
            <el-input v-model="config.app_wxopen_appid" placeholder="WeChat OpenPlatformID" />
          </el-form-item>
          <el-form-item label="WeChat OpenPlatformSecret Key">
            <el-input v-model="config.app_wxopen_appkey" type="password" placeholder="WeChat OpenPlatformSecret Key" show-password />
          </el-form-item>

          <el-divider content-position="left">Mobile Authentication</el-divider>
          <el-form-item label="appMobile AuthenticationAK">
            <el-input v-model="config.app_mobile_ak" placeholder="appMobile AuthenticationAK" />
          </el-form-item>
          <el-form-item label="appMobile AuthenticationSK">
            <el-input v-model="config.app_mobile_sk" type="password" placeholder="appMobile AuthenticationSK" show-password />
          </el-form-item>

          <el-divider content-position="left">Juhe Payment</el-divider>
          <el-form-item label="AppJuhe Alipay">
            <el-radio-group v-model="config.app_juhepay_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Juhe Payment Merchant Number">
            <el-input v-model="config.juhepay_mchid" placeholder="Juhe Payment Merchant Number" />
          </el-form-item>
          <el-form-item label="Juhe Payment App ID">
            <el-input v-model="config.juhepay_appid" placeholder="Juhe Payment App ID" />
          </el-form-item>
          <el-form-item label="Juhe Payment App Key">
            <el-input v-model="config.juhepay_appkey" type="password" placeholder="Juhe Payment App Key" show-password />
          </el-form-item>

          <el-divider content-position="left">Heepay Payment</el-divider>
          <el-form-item label="App Heepay">
            <el-radio-group v-model="config.app_heepay_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Heepay Merchant Number">
            <el-input v-model="config.heepay_agent_id" placeholder="Heepay Merchant Number" />
          </el-form-item>
          <el-form-item label="Heepay Secret Key">
            <el-input v-model="config.heepay_key" type="password" placeholder="Heepay Secret Key" show-password />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- H5 PaymentConfiguration -->
      <el-tab-pane label="H5PaymentConfiguration" name="h5payment">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">H5 Alipay</el-divider>
          <el-form-item label="H5AlipayMode">
            <el-radio-group v-model="config.h5_alipay_type">
              <el-radio :label="1">Alipay</el-radio>
              <el-radio :label="2">WeChat</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="H5Alipay App ID">
            <el-input v-model="config.h5_alipay_appid" placeholder="H5Alipay App ID" />
          </el-form-item>
          <el-form-item label="H5AlipayPrivate Key">
            <el-input v-model="config.h5_alipay_rsaPrivateKey" type="password" placeholder="H5AlipayPrivate Key" show-password />
          </el-form-item>
          <el-form-item label="H5AlipayPublic Key">
            <el-input v-model="config.h5_alipay_rsaPublicKey" type="textarea" placeholder="H5AlipayPublic Key" />
          </el-form-item>

          <el-divider content-position="left">H5 WeChatPayment</el-divider>
          <el-form-item label="H5WeChatMode">
            <el-radio-group v-model="config.h5_wxpay_type">
              <el-radio :label="1">WeChat</el-radio>
              <el-radio :label="2">Fubei</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="H5WeChatAppID">
            <el-input v-model="config.h5_wxpay_appid" placeholder="H5WeChatAppID" />
          </el-form-item>
          <el-form-item label="H5WeChatAppKey">
            <el-input v-model="config.h5_wxpay_appkey" type="password" placeholder="H5WeChatAppKey" show-password />
          </el-form-item>
          <el-form-item label="H5WeChatMerchantID">
            <el-input v-model="config.h5_wxpay_mchid" placeholder="H5WeChatMerchantID" />
          </el-form-item>
          <el-form-item label="H5WeChatMerchantKEY">
            <el-input v-model="config.h5_wxpay_mchkey" type="password" placeholder="H5WeChatMerchantKEY" show-password />
          </el-form-item>

          <el-divider content-position="left">FubeiPayment</el-divider>
          <el-form-item label="Fubeiappid">
            <el-input v-model="config.fb_appid" placeholder="Fubeiappid" />
          </el-form-item>
          <el-form-item label="Fubeiappkey">
            <el-input v-model="config.fb_appkey" type="password" placeholder="Fubeiappkey" show-password />
          </el-form-item>
          <el-form-item label="Fubei Store Number">
            <el-input v-model="config.fb_store_id" placeholder="Fubei Store Number" />
          </el-form-item>

          <el-divider content-position="left">Epay</el-divider>
          <el-form-item label="Epay Access Mode">
            <el-radio-group v-model="config.epay_alipay_status">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Epay API">
            <el-input v-model="config.epay_api_url" placeholder="Epay API" />
          </el-form-item>
          <el-form-item label="Epay ID">
            <el-input v-model="config.epay_api_id" placeholder="Epay ID" />
          </el-form-item>
          <el-form-item label="Epay Secret Key">
            <el-input v-model="config.epay_api_key" type="password" placeholder="Epay Secret Key" show-password />
          </el-form-item>
          <el-form-item label="Epay Transport Mode">
            <el-input v-model="config.epay_api_transport" placeholder="Epay Transport Mode" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Express与SMS -->
      <el-tab-pane label="ExpressandSMS" name="express">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Express100</el-divider>
          <el-form-item label="Express100Key">
            <el-input v-model="config.express_delivery_key" type="password" placeholder="Express100Key" show-password />
          </el-form-item>
          <el-form-item label="Express100customer">
            <el-input v-model="config.express_delivery_customer" placeholder="Express100customer" />
          </el-form-item>

          <el-divider content-position="left">SMSPay</el-divider>
          <el-form-item label="SMS Pay Account Number">
            <el-input v-model="config.sms_dxb_username" placeholder="SMS Pay Account Number" />
          </el-form-item>
          <el-form-item label="SMSPayPassword">
            <el-input v-model="config.sms_dxb_password" type="password" placeholder="SMSPayPassword" show-password />
          </el-form-item>
          <el-form-item label="SMSSignatureName">
            <el-input v-model="config.sms_dxb_sign" placeholder="SMSSignatureName" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Home弹窗 -->
      <el-tab-pane label="HomeModal" name="popup">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">HomeModalConfiguration</el-divider>
          <el-form-item label="HomeModalSwitch">
            <el-radio-group v-model="config.is_open_index_pop">
              <el-radio :label="1">Enable</el-radio>
              <el-radio :label="0">Close</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="HomeModalBackground Icon">
            <el-input v-model="config.is_open_index_pop_content" placeholder="HomeModalBackground Icon URL" />
          </el-form-item>
          <el-form-item label="HomeModalContent">
            <el-input v-model="config.is_open_index_pop_content_en" type="textarea" placeholder="HomeModalContent" />
          </el-form-item>
          <el-form-item label="HomeModalEnglishContent">
            <el-input v-model="config.is_open_index_pop_content_es" type="textarea" placeholder="HomeModalEnglishContent" />
          </el-form-item>
          <el-form-item label="HomeModalSpanishContent">
            <el-input v-model="config.is_open_index_pop_content_es" type="textarea" placeholder="HomeModalSpanishContent" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- SystemConfiguration -->
      <el-tab-pane label="SystemConfiguration" name="system">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Prize and Full Reduction Configuration</el-divider>
          <el-form-item label="Prize Balance Ratio">
            <el-input v-model="config.pkinteger" placeholder="Prize Balance Ratio" />
          </el-form-item>
          <el-form-item label="Full ReductionConfiguration">
            <el-input v-model="config.interger2" placeholder="Full ReductionConfiguration" />
          </el-form-item>
          <el-form-item label="Ratio Configuration">
            <el-input v-model="config.interger2_bili" placeholder="Ratio Configuration" />
          </el-form-item>
          <el-form-item label="B Interface Enable Items - Consumption Value">
            <el-input v-model="config.ab_consumption_value" placeholder="B Interface Enable Items - Consumption Value" />
          </el-form-item>

          <el-divider content-position="left">SystemAnnouncement</el-divider>
          <el-form-item label="SystemAnnouncement">
            <el-input v-model="config.system_notice" type="textarea" placeholder="SystemAnnouncement" />
          </el-form-item>
          <el-form-item label="SystemAnnouncementEnglish">
            <el-input v-model="config.system_notice_en" type="textarea" placeholder="SystemAnnouncementEnglish" />
          </el-form-item>
          <el-form-item label="SystemAnnouncementSpanish">
            <el-input v-model="config.system_notice_es" type="textarea" placeholder="SystemAnnouncementSpanish" />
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

const activeTab = ref('basic')
const saving = ref(false)

const config = ref({
  // Basic Info
  app_name: '',
  app_name_en: '',
  app_name_es: '',
  logo: '',
  user_img: '',
  bg_music_url: '',
  kefu_image: '',
  // 分享Configuration
  is_open_group_qrcode: 0,
  group_qrcode: '',
  wx_share_title: '',
  wx_share_title_en: '',
  wx_share_title_es: '',
  wx_share_desc: '',
  wx_share_desc_en: '',
  wx_share_desc_es: '',
  wx_share_image: '',
  share_bg: '',
  share_ewm_bg: '',
  h5_share_ewm_bg: '',
  matching_card_bg: '',
  // 链接Configuration
  h5_url: '',
  tg_h5_url: '',
  icp_record: '',
  ios_down_url: '',
  android_down_url: '',
  // 图IconConfiguration
  daily_coupon_icon: '',
  daily_box_icon: '',
  daily_balance_icon: '',
  // 小程序Configuration
  old_wxamp_appid: '',
  wxamp_appid: '',
  wxamp_appkey: '',
  wxamp_pay_appid: '',
  wxamp_pay_appkey: '',
  // Payment宝Configuration
  app_alipay_status: 0,
  app_alipay2_status: 0,
  app_alipay_appid: '',
  app_alipay_rsaPrivateKey: '',
  app_alipay_rsaPublicKey: '',
  app_alipay_appid2: '',
  app_alipay_rsaPrivateKey2: '',
  app_alipay_rsaPublicKey2: '',
  // 微信PaymentConfiguration
  app_wxpay_status: 0,
  app_wxpay_mchid: '',
  app_wxpay_key: '',
  app_wxpay_appid: '',
  app_wxpay_appkey: '',
  // 微信开放Platform
  app_wxopen_appid: '',
  app_wxopen_appkey: '',
  // 号码认证
  app_mobile_ak: '',
  app_mobile_sk: '',
  // 聚合Payment
  app_juhepay_status: 0,
  juhepay_mchid: '',
  juhepay_appid: '',
  juhepay_appkey: '',
  // 汇付Payment
  app_heepay_status: 0,
  heepay_agent_id: '',
  heepay_key: '',
  // H5 Payment宝
  h5_alipay_type: 1,
  h5_alipay_appid: '',
  h5_alipay_rsaPrivateKey: '',
  h5_alipay_rsaPublicKey: '',
  // H5 微信Payment
  h5_wxpay_type: 1,
  h5_wxpay_appid: '',
  h5_wxpay_appkey: '',
  h5_wxpay_mchid: '',
  h5_wxpay_mchkey: '',
  // 付呗Payment
  fb_appid: '',
  fb_appkey: '',
  fb_store_id: '',
  // 易Payment
  epay_alipay_status: 0,
  epay_api_url: '',
  epay_api_id: '',
  epay_api_key: '',
  epay_api_transport: '',
  // Express100
  express_delivery_key: '',
  express_delivery_customer: '',
  // SMS宝
  sms_dxb_username: '',
  sms_dxb_password: '',
  sms_dxb_sign: '',
  // Home弹窗
  is_open_index_pop: 0,
  is_open_index_pop_content: '',
  is_open_index_pop_content_en: '',
  is_open_index_pop_content_es: '',
  // SystemConfiguration
  pkinteger: '',
  interger2: '',
  interger2_bili: '',
  ab_consumption_value: '',
  system_notice: '',
  system_notice_en: '',
  system_notice_es: '',
})

onMounted(async () => {
  try {
    const res = await api.get('/config/website')
    if (res.code === 200 && res.data) {
      // 合并现HasConfiguration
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
    const res = await api.post('/config/website', config.value)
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
  // 重新加载Configuration
  onMounted()
}
</script>

<style scoped>
.website-config {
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
