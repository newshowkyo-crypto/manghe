<template>
  <div class="online-service">
    <van-nav-bar :title="$t('onlineService.title')" left-arrow @click-left="$router.back()" />

    <!-- 客服入口（LOOP-K N25 / G-56：WhatsApp 链接由后台配置驱动；未配置时不渲染） -->
    <div class="service-grid" v-if="waLink || servicePhone">
      <a
        v-if="waLink"
        class="service-card"
        :href="waLink"
        target="_blank"
        rel="noopener noreferrer"
      >
        <div class="service-icon-wrap" style="background: rgba(7, 193, 96, 0.12)">
          <van-icon name="chat-o" size="28" color="var(--success)" />
        </div>
        <div class="service-name">{{ $t('onlineService.whatsapp_service') }}</div>
        <div class="service-desc">{{ $t('onlineService.whatsapp_desc') }}</div>
      </a>
      <button type="button"
        v-if="servicePhone"
        class="service-card"
        @click="handlePhone"
      >
        <div class="service-icon-wrap" style="background: rgba(25, 137, 250, 0.12)">
          <van-icon name="phone-o" size="28" color="var(--info)" />
        </div>
        <div class="service-name">{{ $t('onlineService.phone_service') }}</div>
        <div class="service-desc">{{ servicePhone }}</div>
      </button>
    </div>

    <!-- 客服工作时间 -->
    <div class="work-time-card" v-if="workTime">
      <div class="card-title">
        <van-icon name="clock-o" size="16" color="var(--brand-primary-text)" />
        <span>{{ $t('onlineService.service_time') }}</span>
      </div>
      <div class="work-time-text">{{ workTime }}</div>
    </div>

    <!-- 常见问题 -->
    <div class="section-title-bar">
      <span class="section-title">{{ $t('onlineService.faq_title') }}</span>
    </div>

    <van-collapse v-model="activeFaq" accordion class="faq-list">
      <van-collapse-item
        v-for="faq in faqList"
        :key="faq.id"
        :title="faq.question"
        :name="faq.id"
      >
        {{ faq.answer }}
      </van-collapse-item>
    </van-collapse>

    <!-- 底部联系按钮（N25：同一个 WhatsApp 链接；未配置时不渲染） -->
    <div class="bottom-bar" v-if="waLink">
      <a class="wa-btn" :href="waLink" target="_blank" rel="noopener noreferrer">
        <van-button type="success" block round icon="chat-o">
          {{ $t('onlineService.whatsapp_write_us') }}
        </van-button>
      </a>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { showToast } from 'vant'
import api from '../../utils/api'

// 此前脚本段直接使用 computed / $t 但均未引入 → setup 抛错、页面白屏并拖垮后续路由视图
const { t } = useI18n()

const workTime = ref('')
const activeFaq = ref('')
const config = ref({})
// 客服电话由 /common/get_config/service 提供；不再内置中国 400 号码兜底（MX 站未配置时留空）
const servicePhone = ref('')
const customFaqList = ref([])

// N25（G-56）：渲染前用与后端相同的规则校验号码——绕过保存接口写进去的非法值按未配置处理
function normalizeWhatsApp(raw) {
  const digits = String(raw || '').replace(/[\s\-()+]/g, '')
  if (!/^\d+$/.test(digits)) return null
  if (/^52\d{10}$/.test(digits)) return '521' + digits.slice(2)
  if (/^\d{10}$/.test(digits)) return '521' + digits
  return null
}

const waLink = computed(() => {
  const n = normalizeWhatsApp(config.value.whatsapp)
  return n ? 'https://wa.me/' + n : ''
})

const handlePhone = () => {
  showToast(t('onlineService.phone_template', { phone: servicePhone.value }))
}

const faqList = computed(() => {
  if (customFaqList.value.length) return customFaqList.value
  return [
    { id: '1', question: t('onlineService.faq_1_question'), answer: t('onlineService.faq_1_answer') },
    { id: '2', question: t('onlineService.faq_2_question'), answer: t('onlineService.faq_2_answer') },
    { id: '3', question: t('onlineService.faq_3_question'), answer: t('onlineService.faq_3_answer') },
    { id: '4', question: t('onlineService.faq_4_question'), answer: t('onlineService.faq_4_answer') },
    { id: '5', question: t('onlineService.faq_5_question'), answer: t('onlineService.faq_5_answer') },
    { id: '6', question: t('onlineService.faq_6_question'), answer: t('onlineService.faq_6_answer') }
  ]
})

const loadConfig = async () => {
  try {
    // 原版契约：/api/common/get_config/service 返回客服配置
    const res = await api.get('/common/get_config/service')
    const data = res.data || {}
    config.value = data
    if (data.work_time) {
      workTime.value = data.work_time
    } else if (data.service_time) {
      workTime.value = data.service_time
    }
    if (data.phone) {
      servicePhone.value = data.phone
    }
    if (data.faq_list?.length) {
      customFaqList.value = data.faq_list
    }
  } catch (e) {
    // 使用默认配置
  }
}

onMounted(() => {
  loadConfig()
})
</script>

<style scoped>
.online-service { min-height: 100vh; background: var(--bg-page); padding-bottom: 80px; }
.service-grid { display: flex; gap: 12px; padding: 16px 12px 0; }
.service-card { flex: 1; min-width: 0; font: inherit; overflow-wrap: anywhere; border: 0; cursor: pointer; background: var(--bg-card-solid); border-radius: 12px; padding: 16px 12px; text-align: center; box-shadow: var(--shadow-card); color: inherit; text-decoration: none; display: block; }
.service-icon-wrap { width: 48px; height: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 8px; }
.service-name { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.service-desc { font-size: 12px; color: var(--text-secondary); margin-top: 4px; word-break: break-all; }
.work-time-card { margin: 16px 12px 0; padding: 14px 16px; background: var(--bg-card-solid); border-radius: 12px; box-shadow: var(--shadow-card); }
.card-title { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-secondary); }
.work-time-text { font-size: 14px; color: var(--text-primary); margin-top: 6px; }
.section-title-bar { padding: 16px 16px 8px; }
.section-title { font-size: 15px; font-weight: 600; color: var(--text-primary); }
.faq-list { margin: 0 12px; }
.bottom-bar { max-width: 500px; margin: auto; position: fixed; left: 0; right: 0; bottom: 0; padding: 12px 16px calc(16px + env(safe-area-inset-bottom)); background: var(--bg-page); }
.wa-btn { display: block; text-decoration: none; }
</style>
