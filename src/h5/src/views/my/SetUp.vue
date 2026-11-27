<!-- 原版页面路径: /pages/my/setUp/index -->
<template>
  <div class="setup-page">
    <van-nav-bar :title="$t('setup.title')" left-arrow @click-left="$router.back()" />

    <div class="setup-content">
      <!-- 缓存设置 -->
      <van-cell-group inset>
        <van-cell
          :title="$t('setup.clear_cache')"
          is-link
          @click="clearCache"
        />
      </van-cell-group>

      <!-- 其他设置 -->
      <van-cell-group inset style="margin-top: 12px">
        <van-cell
          :title="$t('setup.about')"
          is-link
          to="/info/about"
        />
        <van-cell
          :title="$t('setup.feedback')"
          is-link
          to="/info/feedback"
        />
        <van-cell
          :title="$t('setup.privacy_center')"
          is-link
          to="/my/privacy"
        />
        <van-cell
          :title="$t('setup.account_safety')"
          is-link
          to="/features/accountSecurity"
        />
      </van-cell-group>

      <!-- 版本信息 -->
      <div class="version-info">
        {{ $t('setup.version', { version: '1.0.0' }) }}
      </div>

      <!-- 退出登录（N41/v1.10：不是危险操作，改中性描边——红色只用于危险、警示与删除，G-70） -->
      <div class="logout-btn" v-if="isLoggedIn">
        <van-button plain round block @click="handleLogout">
          {{ $t('setup.logout') }}
        </van-button>
      </div>
    </div>

  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { showToast, showDialog } from 'vant'
import { useUserStore } from '../../stores/user'
import { useI18n } from 'vue-i18n'

// 模板/脚本均使用 t()，此前脚本段未定义（未定义引用，触发即 ReferenceError）
const { t } = useI18n()

const router = useRouter()
const userStore = useUserStore()
const isLoggedIn = !!localStorage.getItem('token')

const clearCache = () => {
  showToast(t('setup.clear_cache_done'))
}

const handleLogout = () => {
  showDialog({
    title: t('setup.logout_confirm_title'),
    message: t('setup.logout_confirm'),
    confirmButtonText: t('common.confirm'),
    cancelButtonText: t('common.cancel')
  }).then(() => {
    userStore.logout()
    router.push('/')
  })
}
</script>

<style scoped>
.setup-page {
  min-height: 100vh;
  background: var(--bg-page);
  padding-bottom: 20px;
}

.setup-content { padding-top: 12px; }

.version-info {
  text-align: center;
  padding: 20px;
  font-size: var(--fs-xs);
  color: var(--text-placeholder);
}

.logout-btn {
  padding: 0 16px;
  margin-top: 20px;
}
</style>
