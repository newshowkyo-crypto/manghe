<template>
  <div class="about">
    <van-nav-bar :title="$t('About.title')" left-arrow @click-left="$router.back()" />

    <!-- 加载骨架 -->
    <div v-if="loading" class="skeleton-wrap">
      <div class="skeleton-logo skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line short skeleton"></div>
      <div class="skeleton-block skeleton"></div>
    </div>

    <!-- 错误状态 -->
    <div v-else-if="error" class="error-wrap">
      <van-empty image="error" :description="$t('About.loading_failed')">
        <van-button type="primary" round @click="loadData">{{ $t('About.reload') }}</van-button>
      </van-empty>
    </div>

    <!-- 内容 -->
    <div v-else class="scroll-container">
      <!-- 品牌区域 -->
      <div class="brand-card">
        <div class="brand-logo">
          <img :src="info.logo || defaultLogo" alt="logo" />
        </div>
        <div class="brand-name">{{ info.name || info.app_name || 'Caja Misteriosa MX' }}</div>
        <div class="brand-version">{{ $t('About.version', { version: version }) }}</div>
      </div>

      <!-- 公司介绍 -->
      <div class="section-card" v-if="info.introduction || info.about || info.description">
        <div class="section-title">
          <van-icon name="info-o" size="16" color="var(--brand-primary-text)" />
          {{ $t('About.company_intro') }}
        </div>
        <div class="section-body" v-html="sanitizeHtml(info.introduction || info.about || info.description)"></div>
      </div>

      <!-- 联系方式 -->
      <div class="section-card" v-if="hasContact">
        <div class="section-title">
          <van-icon name="phone-o" size="16" color="var(--brand-primary-text)" />
          {{ $t('About.contact') }}
        </div>
        <van-cell-group inset>
          <van-cell
            v-if="info.phone || info.service_phone"
            :title="$t('About.service_phone')"
            :value="info.phone || info.service_phone"
            is-link
            @click="callPhone(info.phone || info.service_phone)"
          />
          <van-cell
            v-if="info.email"
            :title="$t('About.email')"
            :value="info.email"
          />
          <van-cell
            v-if="info.wechat || info.wechat_service"
            :title="$t('About.wechat_service')"
            :value="info.wechat || info.wechat_service"
          />
          <van-cell
            v-if="info.address"
            :title="$t('About.address')"
            :value="info.address"
          />
        </van-cell-group>
      </div>

      <!-- 备案信息 -->
      <div class="section-card" v-if="info.icp || info.record_number || info.beian">
        <div class="section-title">
          <van-icon name="shield-o" size="16" color="var(--brand-primary-text)" />
          {{ $t('About.record_info') }}
        </div>
        <div class="record-text">
          {{ info.icp || info.record_number || info.beian }}
        </div>
      </div>

      <!-- 操作入口 -->
      <div class="section-card">
        <van-cell-group inset>
          <van-cell :title="$t('About.check_update')" is-link @click="checkUpdate">
            <template #value>
              <span class="text-secondary">{{ $t('About.current_version', { version: version }) }}</span>
            </template>
          </van-cell>
          <van-cell :title="$t('About.user_agreement')" is-link @click="goProtocol" />
          <van-cell :title="$t('About.privacy_policy')" is-link @click="goPrivacy" />
        </van-cell-group>
      </div>

      <!-- 版权信息 -->
      <div class="copyright" v-if="info.copyright || info.icp">
        {{ info.copyright || '' }}
        <a v-if="info.icp_link" :href="info.icp_link" target="_blank">{{ info.icp }}</a>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useI18n } from 'vue-i18n'
import api from '../../utils/api'
import { sanitizeHtml } from '../../utils/sanitize'

const router = useRouter()
const { t } = useI18n()
const loading = ref(true)
const error = ref(false)
const info = ref({})
const version = ref('1.0.0')
const defaultLogo = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="120" height="120"%3E%3Crect fill="%23eee" width="120" height="120"/%3E%3Ctext fill="%23999" font-family="sans-serif" font-size="14" dy="10.5" font-weight="bold" x="50%25" y="50%25" text-anchor="middle"%3ELogo%3C/text%3E%3C/svg%3E'

const hasContact = computed(() => {
  return info.value.phone || info.value.service_phone || info.value.email ||
    info.value.wechat || info.value.wechat_service || info.value.address
})

const callPhone = (phone) => {
  if (phone) {
    window.location.href = `tel:${phone}`
  }
}

const checkUpdate = () => {
  showToast(t('About.latest_version'))
}

const goProtocol = () => {
  router.push('/info/protocol-list')
}

const goPrivacy = () => {
  router.push('/info/protocol-list')
}

const loadData = async () => {
  loading.value = true
  error.value = false
  try {
    // 原版契约：/api/common/get_general 返回站点配置
    const res = await api.get('/common/get_general')
    info.value = res.data || {}
    if (info.value.version) {
      version.value = info.value.version
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.about {
  min-height: 100vh;
  background: var(--bg-page);
  display: flex;
  flex-direction: column;
}

.skeleton-wrap { padding: 16px; }
.skeleton-logo {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  margin: 0 auto 12px;
}
.skeleton-line {
  height: 14px;
  margin-bottom: 8px;
  border-radius: var(--radius-xs);
}
.skeleton-line.short { width: 50%; }
.skeleton-block {
  height: 100px;
  margin-top: 10px;
  border-radius: var(--radius-md);
}

.scroll-container {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding-bottom: 20px;
}

.brand-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 30px 16px;
  background: var(--brand-gradient);
  color: var(--c-on-light);
}
.brand-logo {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  overflow: hidden;
  margin-bottom: 10px;
  background: rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
}
.brand-logo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.brand-name {
  font-size: var(--fs-xl);
  font-weight: var(--fw-bold);
  margin-bottom: 4px;
}
.brand-version {
  font-size: var(--fs-xs);
  color: var(--c-on-light);
}

.section-card {
  margin: 12px;
  padding: 14px 16px;
  background: var(--bg-card-solid);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
}
.section-card .van-cell-group {
  margin: 0;
}
.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
  color: var(--text-primary);
  margin-bottom: 10px;
}
.section-body {
  font-size: var(--fs-sm);
  color: var(--text-regular);
  line-height: 1.8;
  word-break: break-word;
}
.section-body :deep(p) { margin: 0 0 10px; }

.record-text {
  font-size: var(--fs-sm);
  color: var(--text-secondary);
  line-height: 1.8;
}

.text-secondary {
  color: var(--text-secondary);
}

.copyright {
  text-align: center;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
  padding: 12px;
  line-height: 1.6;
}
.copyright a {
  color: var(--text-placeholder);
}
</style>
