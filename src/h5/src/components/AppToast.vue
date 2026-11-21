<script setup>
/**
 * 轻量 Toast —— 对标 uView Plus `uv-toast`
 * 用法：const toast = useToast(); toast('提示') / toast.success('成功')
 */
import { ref } from 'vue'

const visible = ref(false)
const message = ref('')
const type = ref('default')
let timer = null

function show(msg, t = 'default', duration = 2000) {
  message.value = msg
  type.value = t
  visible.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { visible.value = false }, duration)
}

export function useToast() {
  return {
    visible, message, type,
    show,
    success: m => show(m, 'success'),
    error: m => show(m, 'error'),
    warning: m => show(m, 'warning'),
    loading: m => show(m, 'loading', 99999),
    hide: () => { clearTimeout(timer); visible.value = false },
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="app-toast">
      <div v-if="visible" class="app-toast" :class="`app-toast--${type}`">
        <span v-if="type === 'success'" class="app-toast__icon">✓</span>
        <span v-else-if="type === 'error'" class="app-toast__icon">✕</span>
        <span v-else-if="type === 'loading'" class="app-toast__icon app-toast__icon--spin">◠</span>
        <span v-else-if="type === 'warning'" class="app-toast__icon">!</span>
        <span class="app-toast__text">{{ message }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.app-toast {
  position: fixed;
  left: 50%;
  top: 45%;
  transform: translate(-50%, -50%);
  min-width: 240rpx;
  max-width: 70vw;
  padding: 28rpx 32rpx;
  border-radius: var(--radius-lg);
  background: rgba(48, 49, 51, 0.9);
  backdrop-filter: blur(20rpx);
  color: #fff;
  font-size: var(--fs-base);
  text-align: center;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12rpx;
  pointer-events: none;
}
.app-toast__icon { font-size: 44rpx; line-height: 1; }
.app-toast__icon--spin { animation: app-spin 0.9s linear infinite; }
.app-toast--success .app-toast__icon { color: #4ADE80; }
.app-toast--error .app-toast__icon { color: #F87171; }
.app-toast--warning .app-toast__icon { color: var(--brand-primary); }

.app-toast-enter-active, .app-toast-leave-active { transition: opacity 0.22s ease, transform 0.22s ease; }
.app-toast-enter-from, .app-toast-leave-to { opacity: 0; transform: translate(-50%, -46%) scale(0.94); }

@keyframes app-spin { to { transform: rotate(360deg); } }
</style>
