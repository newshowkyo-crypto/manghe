<template>
  <div v-if="showInstallPrompt" class="pwa-install-mask">
    <div class="pwa-install-dialog">
      <div class="pwa-install-icon">
        <img src="/icons/icon-192x192.png" alt="Caja Misteriosa MX" width="72" height="72" />
      </div>
      <h3 class="pwa-install-title">{{ $t('pwa.install_title') }}</h3>
      <p class="pwa-install-message">{{ $t('pwa.install_message') }}</p>
      <div class="pwa-install-steps">
        <div class="pwa-install-step">
          <span class="step-number">1</span>
          <span class="step-text">{{ $t('pwa.install_step1') }}</span>
        </div>
        <div class="pwa-install-step">
          <span class="step-number">2</span>
          <span class="step-text">{{ $t('pwa.install_step2') }}</span>
        </div>
        <div class="pwa-install-step">
          <span class="step-number">3</span>
          <span class="step-text">{{ $t('pwa.install_step3') }}</span>
        </div>
      </div>
      <div class="pwa-install-actions">
        <button class="pwa-install-btn-primary" @click="handleInstall">
          {{ $t('pwa.install_now') }}
        </button>
        <button class="pwa-install-btn-secondary" @click="handleDismiss">
          {{ $t('pwa.install_later') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'

const showInstallPrompt = ref(false)
let deferredPrompt = null

// 监听安装提示事件
onMounted(() => {
  window.addEventListener('beforeinstallprompt', (e) => {
    // 阻止默认行为
    e.preventDefault()
    // 保存事件
    deferredPrompt = e
    // 首开成功后才弹（J23：Instala la app y recibe 1 caja GRATIS）
    if (localStorage.getItem('mx_first_open_done') === '1') {
      showInstallPrompt.value = true
    }
  })

  // 监听安装完成 → 领奖励（J23：device 级一次）
  window.addEventListener('appinstalled', () => {
    showInstallPrompt.value = false
    deferredPrompt = null
    try {
      import('../utils/api').then(({ default: api }) => {
        const fp = localStorage.getItem('mx_device_fp') || ('fp-' + Math.random().toString(36).slice(2, 10))
        localStorage.setItem('mx_device_fp', fp)
        api.post('/pwa/installed', { device_fp: fp }).catch(() => {})
      })
    } catch (e) { /* ignore */ }
  })
})

// 处理安装
async function handleInstall() {
  if (!deferredPrompt) return

  // 显示安装提示
  deferredPrompt.prompt()

  // 等待用户选择
  const { outcome } = await deferredPrompt.userChoice

  if (outcome === 'accepted') {
    console.log('User accepted install')
  } else {
    console.log('User dismissed install')
  }

  // 清除
  deferredPrompt = null
  showInstallPrompt.value = false
}

// 稍后安装
function handleDismiss() {
  showInstallPrompt.value = false
}
</script>

<style scoped>
.pwa-install-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  animation: fadeIn 0.3s ease;
}

.pwa-install-dialog {
  background: #fff;
  border-radius: 16px;
  padding: 32px 24px;
  max-width: 340px;
  width: 90%;
  text-align: center;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
  animation: popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.pwa-install-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 16px;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 4px 12px rgba(255, 169, 51, 0.3);
}

.pwa-install-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pwa-install-title {
  font-size: 18px;
  font-weight: 600;
  color: #303133;
  margin: 0 0 8px;
}

.pwa-install-message {
  font-size: 14px;
  color: #606266;
  line-height: 1.6;
  margin: 0 0 20px;
}

.pwa-install-steps {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 24px;
  padding: 16px;
  background: #F5F7FF;
  border-radius: 12px;
  text-align: left;
}

.pwa-install-step {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  color: #606266;
}

.step-number {
  width: 24px;
  height: 24px;
  background: linear-gradient(135deg, #FFA933 0%, #FF7A45 100%);
  color: var(--c-on-light);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.pwa-install-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pwa-install-btn-primary {
  width: 100%;
  padding: 12px 24px;
  border: none;
  border-radius: 8px;
  background: linear-gradient(135deg, #FFA933 0%, #FF7A45 100%);
  color: var(--c-on-light);
  font-size: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
}

.pwa-install-btn-primary:active {
  transform: scale(0.98);
}

.pwa-install-btn-secondary {
  width: 100%;
  padding: 12px 24px;
  border: 1px solid rgba(48, 49, 51, 0.1);
  border-radius: 8px;
  background: #fff;
  color: #606266;
  font-size: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
}

.pwa-install-btn-secondary:active {
  background: #f5f5f5;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes popIn {
  0% { opacity: 0; transform: scale(0.8); }
  60% { opacity: 1; transform: scale(1.06); }
  100% { transform: scale(1); }
}

/* 暗色模式适配 */
[data-theme='dark'] .pwa-install-dialog {
  background: #1E2034;
}

[data-theme='dark'] .pwa-install-title {
  color: #E8E9ED;
}

[data-theme='dark'] .pwa-install-message {
  color: #A8ABB5;
}

[data-theme='dark'] .pwa-install-steps {
  background: #23253A;
}

[data-theme='dark'] .pwa-install-step {
  color: #A8ABB5;
}

[data-theme='dark'] .pwa-install-btn-secondary {
  background: #1E2034;
  color: #A8ABB5;
  border-color: rgba(255, 255, 255, 0.1);
}

[data-theme='dark'] .pwa-install-btn-secondary:active {
  background: #23253A;
}
</style>
