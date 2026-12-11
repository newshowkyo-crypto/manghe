<template>
  <div v-if="showPrompt" class="pwa-update-mask">
    <div class="pwa-update-dialog">
      <div class="pwa-update-icon">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12a9 9 0 1 1-9-9" />
          <path d="M21 3v6h-6" />
          <path d="M12 8v4l3 3" />
        </svg>
      </div>
      <h3 class="pwa-update-title">{{ $t('pwa.update_title') }}</h3>
      <p class="pwa-update-message">{{ $t('pwa.update_message') }}</p>
      <div class="pwa-update-actions">
        <button class="pwa-update-btn-primary" @click="handleUpdate">
          {{ $t('pwa.update_now') }}
        </button>
        <button class="pwa-update-btn-secondary" @click="handleLater">
          {{ $t('pwa.update_later') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

const showPrompt = ref(false)
let refreshing = false
let registration = null

// 监听 Service Worker 更新
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.ready.then((reg) => {
    registration = reg

    // 监听新 Service Worker
    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing
      if (!newWorker) return

      newWorker.addEventListener('statechange', () => {
        // 新 Service Worker 已安装，等待激活
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showPrompt.value = true
        }
      })
    })
  })

  // 监听控制器变化（更新已激活）。
  // 首次安装时 workbox 的 clientsClaim 也会让本页第一次拿到控制器并触发 controllerchange——那不是“更新”，
  // 此前会把每个首次来访的页面强制刷新一次（接口请求全部翻倍）。只有“之前已有控制器、之后换了新的”才刷新
  let hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    if (refreshing) return
    refreshing = true
    window.location.reload()
  })
}

// 立即更新
function handleUpdate() {
  if (registration && registration.waiting) {
    // 通知 Service Worker 跳过等待
    registration.waiting.postMessage({ type: 'SKIP_WAITING' })
  }
  showPrompt.value = false
}

// 稍后更新
function handleLater() {
  showPrompt.value = false
}

onMounted(() => {
  // 检查是否支持 Service Worker
  if (!('serviceWorker' in navigator)) {
    console.log('Service Worker not supported')
  }
})

onUnmounted(() => {
  // 清理
})
</script>

<style scoped>
.pwa-update-mask {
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

.pwa-update-dialog {
  background: #fff;
  border-radius: 16px;
  padding: 32px 24px;
  max-width: 320px;
  width: 90%;
  text-align: center;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
  animation: popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.pwa-update-icon {
  width: 64px;
  height: 64px;
  margin: 0 auto 16px;
  background: rgba(255, 169, 51, 0.12);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--brand-primary-text);
}

.pwa-update-title {
  font-size: 18px;
  font-weight: 600;
  color: #303133;
  margin: 0 0 8px;
}

.pwa-update-message {
  font-size: 14px;
  color: #606266;
  line-height: 1.6;
  margin: 0 0 24px;
}

.pwa-update-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pwa-update-btn-primary {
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

.pwa-update-btn-primary:active {
  transform: scale(0.98);
}

.pwa-update-btn-secondary {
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

.pwa-update-btn-secondary:active {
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
[data-theme='dark'] .pwa-update-dialog {
  background: #1E2034;
}

[data-theme='dark'] .pwa-update-title {
  color: #E8E9ED;
}

[data-theme='dark'] .pwa-update-message {
  color: #A8ABB5;
}

[data-theme='dark'] .pwa-update-btn-secondary {
  background: #1E2034;
  color: #A8ABB5;
  border-color: rgba(255, 255, 255, 0.1);
}

[data-theme='dark'] .pwa-update-btn-secondary:active {
  background: #23253A;
}
</style>
