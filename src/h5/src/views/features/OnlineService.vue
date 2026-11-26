<template>
  <div class="online-service">
    <van-nav-bar :title="$t('onlineService.title')" left-arrow @click-left="$router.back()" />

    <!-- 客服入口 -->
    <div class="service-grid">
      <div
        class="service-card"
        v-for="item in serviceItems"
        :key="item.key"
        @click="handleService(item)"
      >
        <div class="service-icon-wrap" :style="{ background: item.bg }">
          <van-icon :name="item.icon" size="28" :color="item.color" />
        </div>
        <div class="service-name">{{ item.name }}</div>
        <div class="service-desc">{{ item.desc }}</div>
      </div>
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

    <!-- 底部联系按钮 -->
    <div class="bottom-bar">
      <van-button type="primary" block round icon="service-o" @click="contactService">
        {{ $t('onlineService.contact_online_service') }}
      </van-button>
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
const serviceWechat = ref('')
const customFaqList = ref([])

const serviceItems = computed(() => [
  {
    key: 'online',
    name: t('onlineService.online_service'),
    desc: t('onlineService.online_service_desc'),
    icon: 'service-o',
    color: 'var(--brand-primary-text)',
    bg: 'rgba(255, 169, 51, 0.12)'
  },
  {
    key: 'phone',
    name: t('onlineService.phone_service'),
    desc: servicePhone.value,
    icon: 'phone-o',
    color: 'var(--info)',
    bg: 'rgba(25, 137, 250, 0.12)'
  },
  {
    key: 'wechat',
    name: t('onlineService.wechat_service'),
    desc: serviceWechat.value || t('onlineService.wechat_service_desc'),
    icon: 'wechat-o',
    color: 'var(--success)',
    bg: 'rgba(7, 193, 96, 0.12)'
  }
])

const faqList = computed(() => {
  if (customFaqList.value.length) return customFaqList.value
  return [
    {
      id: '1',
      question: t('onlineService.faq_1_question'),
      answer: t('onlineService.faq_1_answer')
    },
    {
      id: '2',
      question: t('onlineService.faq_2_question'),
      answer: t('onlineService.faq_2_answer')
    },
    {
      id: '3',
      question: t('onlineService.faq_3_question'),
      answer: t('onlineService.faq_3_answer')
    },
    {
      id: '4',
      question: t('onlineService.faq_4_question'),
      answer: t('onlineService.faq_4_answer')
    },
    {
      id: '5',
      question: t('onlineService.faq_5_question'),
      answer: t('onlineService.faq_5_answer')
    },
    {
      id: '6',
      question: t('onlineService.faq_6_question'),
      answer: t('onlineService.faq_6_answer')
    }
  ]
})

const handleService = (item) => {
  if (item.key === 'online') {
    contactService()
  } else if (item.key === 'phone') {
    showToast(t('onlineService.phone_template', { phone: item.desc }))
  } else if (item.key === 'wechat') {
    showToast(t('onlineService.wechat_scan_tip'))
  }
}

const contactService = () => {
  showToast(t('onlineService.connecting'))
}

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
    if (data.wechat) {
      serviceWechat.value = data.wechat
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
.online-service {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 80px;
}

.service-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  padding: 12px;
}
.service-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16px 8px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition: transform 0.2s;
}
.service-card:active { transform: scale(0.96); }
.service-icon-wrap {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
}
.service-name {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--text-primary);
}
.service-desc {
  font-size: var(--fs-2xs);
  color: var(--text-placeholder);
  margin-top: 2px;
}

.work-time-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 8px;
}
.work-time-text {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
}

.section-title-bar {
  padding: 12px 16px 8px;
}
.section-title {
  font-size: var(--fs-lg);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
}

.faq-list {
  margin: 0 12px;
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.bottom-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: 500px;
  margin: 0 auto;
  padding: 10px 15px;
  background: var(--bg-card-solid);
  border-top: 1px solid var(--border-color);
}
</style>
