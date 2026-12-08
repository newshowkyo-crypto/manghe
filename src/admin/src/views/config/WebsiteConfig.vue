<template>
  <div class="website-config">
    <el-tabs v-model="activeTab" type="border-card">
      <!-- Basic Info -->
      <el-tab-pane label="基础信息" name="basic">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">APP 信息</el-divider>
          <el-form-item label="APP 名称">
            <el-input v-model="config.app_name" placeholder="APPName" />
          </el-form-item>
          <el-form-item label="APP 英文名">
            <el-input v-model="config.app_name_en" placeholder="APPEnglishName" />
          </el-form-item>
          <el-form-item label="APP 西语名">
            <el-input v-model="config.app_name_es" placeholder="APP SpanishName" />
          </el-form-item>
          <el-form-item label="站点 Logo">
            <el-input v-model="config.logo" placeholder="SiteLogo URL" />
          </el-form-item>
          <el-form-item label="用户默认头像">
            <el-input v-model="config.user_img" placeholder="UserDefaultAvatar URL" />
          </el-form-item>
          <el-form-item label="背景音乐外链">
            <el-input v-model="config.bg_music_url" placeholder="Background MusicExternal Link" />
          </el-form-item>
          <el-form-item label="客服二维码">
            <el-input v-model="config.kefu_image" placeholder="Customer ServiceQR Code URL" />
          </el-form-item>

          <el-divider content-position="left">分享配置</el-divider>
          <el-form-item label="扫码进群开关">
            <el-switch v-model="config.is_open_group_qrcode" :active-value="1" :inactive-value="0" />
          </el-form-item>
          <el-form-item label="进群二维码">
            <el-input v-model="config.group_qrcode" placeholder="Join GroupQR Code URL" />
          </el-form-item>
          <el-form-item label="分享标题">
            <el-input v-model="config.wx_share_title" placeholder="ShareTitle" />
          </el-form-item>
          <el-form-item label="分享英文标题">
            <el-input v-model="config.wx_share_title_en" placeholder="ShareEnglishTitle" />
          </el-form-item>
          <el-form-item label="分享西语标题">
            <el-input v-model="config.wx_share_title_es" placeholder="ShareSpanishTitle" />
          </el-form-item>
          <el-form-item label="分享描述">
            <el-input v-model="config.wx_share_desc" placeholder="ShareDescription" />
          </el-form-item>
          <el-form-item label="分享英文描述">
            <el-input v-model="config.wx_share_desc_en" placeholder="ShareEnglishDescription" />
          </el-form-item>
          <el-form-item label="分享西语描述">
            <el-input v-model="config.wx_share_desc_es" placeholder="ShareSpanishDescription" />
          </el-form-item>
          <el-form-item label="分享缩略图">
            <el-input v-model="config.wx_share_image" placeholder="ShareThumbnail URL" />
          </el-form-item>
          <el-form-item label="邀请背景图">
            <el-input v-model="config.share_bg" placeholder="InvitePleaseBackground Icon URL" />
          </el-form-item>
          <el-form-item label="APP/Mini ProgramPromotionQR CodeBackground Icon">
            <el-input v-model="config.share_ewm_bg" placeholder="APP/Mini ProgramPromotionQR CodeBackground Icon URL" />
          </el-form-item>
          <el-form-item label="H5PromotionQR CodeBackground Icon">
            <el-input v-model="config.h5_share_ewm_bg" placeholder="H5PromotionQR CodeBackground Icon URL" />
          </el-form-item>
          <el-form-item label="对战卡片背景图">
            <el-input v-model="config.matching_card_bg" placeholder="MatchCardBackground Icon URL" />
          </el-form-item>

          <el-divider content-position="left">链接配置</el-divider>
          <el-form-item label="H5SacrificeLink">
            <el-input v-model="config.h5_url" placeholder="H5SacrificeLink" />
          </el-form-item>
          <el-form-item label="H5PromotionLink">
            <el-input v-model="config.tg_h5_url" placeholder="H5PromotionLink" />
          </el-form-item>
          <el-form-item label="ICP 备案号">
            <el-input v-model="config.icp_record" placeholder="ICP Record Number" />
          </el-form-item>
          <el-form-item label="iOS 下载地址">
            <el-input v-model="config.ios_down_url" placeholder="iOS Download URL" />
          </el-form-item>
          <el-form-item label="Android 下载地址">
            <el-input v-model="config.android_down_url" placeholder="Android Download URL" />
          </el-form-item>

          <el-divider content-position="left">图标配置</el-divider>
          <el-form-item label="优惠券图标">
            <el-input v-model="config.daily_coupon_icon" placeholder="CouponIcon URL" />
          </el-form-item>
          <el-form-item label="盲盒图标">
            <el-input v-model="config.daily_box_icon" placeholder="Blind BoxIcon URL" />
          </el-form-item>
          <el-form-item label="余额图标">
            <el-input v-model="config.daily_balance_icon" placeholder="BalanceIcon URL" />
          </el-form-item>

          <el-divider content-position="left">小程序配置</el-divider>
          <el-form-item label="旧小程序 ID">
            <el-input v-model="config.old_wxamp_appid" placeholder="Old Mini Program ID" />
          </el-form-item>
          <el-form-item label="小程序 ID">
            <el-input v-model="config.wxamp_appid" placeholder="Mini ProgramID" />
          </el-form-item>
          <el-form-item label="小程序密钥">
            <el-input v-model="config.wxamp_appkey" type="password" placeholder="Mini ProgramSecret Key" show-password />
          </el-form-item>
          <el-form-item label="支付商户号">
            <el-input v-model="config.wxamp_pay_appid" placeholder="Payment Merchant Number" />
          </el-form-item>
          <el-form-item label="支付密钥">
            <el-input v-model="config.wxamp_pay_appkey" type="password" placeholder="PaymentSecret Key" show-password />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- PaymentConfiguration -->
      <el-tab-pane label="支付配置" name="payment">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">支付宝配置</el-divider>
          <el-form-item label="APP 支付宝">
            <el-radio-group v-model="config.app_alipay_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="App Alipay 2">
            <el-radio-group v-model="config.app_alipay2_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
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

          <el-divider content-position="left">微信支付配置</el-divider>
          <el-form-item label="APP 微信">
            <el-radio-group v-model="config.app_wxpay_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="微信商户 ID">
            <el-input v-model="config.app_wxpay_mchid" placeholder="WeChatMerchantID" />
          </el-form-item>
          <el-form-item label="微信商户密钥">
            <el-input v-model="config.app_wxpay_key" type="password" placeholder="WeChatMerchantKEY" show-password />
          </el-form-item>
          <el-form-item label="微信 AppID">
            <el-input v-model="config.app_wxpay_appid" placeholder="WeChatAppID" />
          </el-form-item>
          <el-form-item label="微信 AppKey">
            <el-input v-model="config.app_wxpay_appkey" type="password" placeholder="WeChatAppKey" show-password />
          </el-form-item>

          <el-divider content-position="left">微信开放平台</el-divider>
          <el-form-item label="微信开放平台 ID">
            <el-input v-model="config.app_wxopen_appid" placeholder="WeChat OpenPlatformID" />
          </el-form-item>
          <el-form-item label="微信开放平台密钥">
            <el-input v-model="config.app_wxopen_appkey" type="password" placeholder="WeChat OpenPlatformSecret Key" show-password />
          </el-form-item>

          <el-divider content-position="left">实名认证</el-divider>
          <el-form-item label="APP 实名认证 AK">
            <el-input v-model="config.app_mobile_ak" placeholder="appMobile AuthenticationAK" />
          </el-form-item>
          <el-form-item label="APP 实名认证 SK">
            <el-input v-model="config.app_mobile_sk" type="password" placeholder="appMobile AuthenticationSK" show-password />
          </el-form-item>

          <el-divider content-position="left">聚合支付</el-divider>
          <el-form-item label="APP 聚合支付宝">
            <el-radio-group v-model="config.app_juhepay_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="聚合支付商户号">
            <el-input v-model="config.juhepay_mchid" placeholder="Juhe Payment Merchant Number" />
          </el-form-item>
          <el-form-item label="聚合支付 AppID">
            <el-input v-model="config.juhepay_appid" placeholder="Juhe Payment App ID" />
          </el-form-item>
          <el-form-item label="聚合支付 AppKey">
            <el-input v-model="config.juhepay_appkey" type="password" placeholder="Juhe Payment App Key" show-password />
          </el-form-item>

          <el-divider content-position="left">汇付支付</el-divider>
          <el-form-item label="APP 汇付">
            <el-radio-group v-model="config.app_heepay_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="汇付商户号">
            <el-input v-model="config.heepay_agent_id" placeholder="Heepay Merchant Number" />
          </el-form-item>
          <el-form-item label="汇付密钥">
            <el-input v-model="config.heepay_key" type="password" placeholder="Heepay Secret Key" show-password />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- H5 PaymentConfiguration -->
      <el-tab-pane label="H5 支付配置" name="h5payment">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">H5 支付宝</el-divider>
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

          <el-divider content-position="left">H5 微信支付</el-divider>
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

          <el-divider content-position="left">付贝支付</el-divider>
          <el-form-item label="付贝 AppID">
            <el-input v-model="config.fb_appid" placeholder="Fubeiappid" />
          </el-form-item>
          <el-form-item label="付贝 AppKey">
            <el-input v-model="config.fb_appkey" type="password" placeholder="Fubeiappkey" show-password />
          </el-form-item>
          <el-form-item label="付贝门店号">
            <el-input v-model="config.fb_store_id" placeholder="Fubei Store Number" />
          </el-form-item>

          <el-divider content-position="left">Epay</el-divider>
          <el-form-item label="Epay 接入方式">
            <el-radio-group v-model="config.epay_alipay_status">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="Epay 接口地址">
            <el-input v-model="config.epay_api_url" placeholder="Epay API" />
          </el-form-item>
          <el-form-item label="Epay 商户 ID">
            <el-input v-model="config.epay_api_id" placeholder="Epay ID" />
          </el-form-item>
          <el-form-item label="Epay 密钥">
            <el-input v-model="config.epay_api_key" type="password" placeholder="Epay Secret Key" show-password />
          </el-form-item>
          <el-form-item label="Epay 传输模式">
            <el-input v-model="config.epay_api_transport" placeholder="Epay Transport Mode" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Express与SMS -->
      <el-tab-pane label="快递与短信" name="express">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">Express100</el-divider>
          <el-form-item label="Express100Key">
            <el-input v-model="config.express_delivery_key" type="password" placeholder="Express100Key" show-password />
          </el-form-item>
          <el-form-item label="Express100customer">
            <el-input v-model="config.express_delivery_customer" placeholder="Express100customer" />
          </el-form-item>

          <el-divider content-position="left">短信支付</el-divider>
          <el-form-item label="短信支付账号">
            <el-input v-model="config.sms_dxb_username" placeholder="SMS Pay Account Number" />
          </el-form-item>
          <el-form-item label="短信支付密码">
            <el-input v-model="config.sms_dxb_password" type="password" placeholder="SMSPayPassword" show-password />
          </el-form-item>
          <el-form-item label="短信签名">
            <el-input v-model="config.sms_dxb_sign" placeholder="SMSSignatureName" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- Home弹窗 -->
      <el-tab-pane label="首页弹窗" name="popup">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">首页弹窗配置</el-divider>
          <el-form-item label="首页弹窗开关">
            <el-radio-group v-model="config.is_open_index_pop">
              <el-radio :label="1">启用</el-radio>
              <el-radio :label="0">关闭</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="首页弹窗背景图">
            <el-input v-model="config.is_open_index_pop_content" placeholder="HomeModalBackground Icon URL" />
          </el-form-item>
          <el-form-item label="首页弹窗内容">
            <el-input v-model="config.is_open_index_pop_content_en" type="textarea" placeholder="HomeModalContent" />
          </el-form-item>
          <el-form-item label="首页弹窗英文内容">
            <el-input v-model="config.is_open_index_pop_content_es" type="textarea" placeholder="HomeModalEnglishContent" />
          </el-form-item>
          <el-form-item label="首页弹窗西语内容">
            <el-input v-model="config.is_open_index_pop_content_es" type="textarea" placeholder="HomeModalSpanishContent" />
          </el-form-item>
        </el-form>
      </el-tab-pane>

      <!-- SystemConfiguration -->
      <el-tab-pane label="系统配置" name="system">
        <el-form :model="config" label-width="160px" class="config-form">
          <el-divider content-position="left">奖品与满减配置</el-divider>
          <el-form-item label="奖品余额比例">
            <el-input v-model="config.pkinteger" placeholder="Prize Balance Ratio" />
          </el-form-item>
          <el-form-item label="满减配置">
            <el-input v-model="config.interger2" placeholder="Full ReductionConfiguration" />
          </el-form-item>
          <el-form-item label="比例配置">
            <el-input v-model="config.interger2_bili" placeholder="Ratio Configuration" />
          </el-form-item>
          <el-form-item label="B Interface Enable Items - Consumption Value">
            <el-input v-model="config.ab_consumption_value" placeholder="B Interface Enable Items - Consumption Value" />
          </el-form-item>

          <el-divider content-position="left">系统公告</el-divider>
          <el-form-item label="系统公告">
            <el-input v-model="config.system_notice" type="textarea" placeholder="SystemAnnouncement" />
          </el-form-item>
          <el-form-item label="系统公告（英文）">
            <el-input v-model="config.system_notice_en" type="textarea" placeholder="SystemAnnouncementEnglish" />
          </el-form-item>
          <el-form-item label="系统公告（西语）">
            <el-input v-model="config.system_notice_es" type="textarea" placeholder="SystemAnnouncementSpanish" />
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
