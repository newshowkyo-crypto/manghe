<template>
  <div class="admin-login">
    <!-- 左侧封面 -->
    <div class="login-cover">
      <div class="cover-content">
        <div class="cover-brand">
          <h1>Caja Misteriosa MX</h1>
        </div>
        <p class="cover-slogan">盲盒运营后台</p>
        
      </div>
    </div>

    <!-- 右侧登录表单 -->
    <div class="login-form">
      <h2 class="form-title">欢迎回来</h2>
      <p class="form-subtitle">请输入用户名和密码登录后台</p>

      <el-form label-position="top" :model="form" class="login-form-body" @submit.prevent="handleLogin">
        <el-form-item label="用户名">
          <el-input
            autocomplete="username"
            v-model="form.username"
            placeholder="请输入用户名"
            aria-label="用户名"
            size="large"
            :prefix-icon="User"
          />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            autocomplete="current-password"
            v-model="form.password"
            type="password"
            placeholder="请输入密码"
            aria-label="密码"
            size="large"
            show-password
            :prefix-icon="Lock"
          />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="form.remember">在此设备保持登录</el-checkbox>
        </el-form-item>
        <el-button
          type="primary"
          size="large"
          :loading="loading"
          style="width: 100%"
          @click="handleLogin"
        >
          登录
        </el-button>
      </el-form>

      <p class="copyright">© 2026 Caja Misteriosa MX。版权所有。</p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock } from '@element-plus/icons-vue'
import api from '../utils/api'

const router = useRouter()
const loading = ref(false)
const form = ref({
  username: '',
  password: '',
  remember: false
})

const handleLogin = async () => {
  if (!form.value.username || !form.value.password) {
    ElMessage.warning('请输入用户名和密码')
    return
  }

  loading.value = true
  try {
    const res = await api.post('/login', {
      username: form.value.username,
      password: form.value.password
    })
    if (res.code === 200) {
      localStorage.setItem('admin_token', res.data.token)
      localStorage.setItem('admin_user', JSON.stringify(res.data.admin))
      if (form.value.remember) {
        localStorage.setItem('admin_remember', '1')
      }
      ElMessage.success('登录成功')
      router.push('/')
    } else {
      ElMessage.error(res.msg)
    }
  } catch (e) {
    // handled by interceptor
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.admin-login {
  display: flex;
  min-height: 100vh;
  background: #f5f7fa;
}

/* 左侧封面：与侧栏同色的纯色底 */
.login-cover {
  width: 48%;
  background: #304156;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cover-content {
  padding: 36px;
  color: #fff;
}

.cover-brand h1 {
  font-size: clamp(26px, 3.7vw, 52px);
  font-weight: 700;
  margin: 0 0 20px 0;
}

.cover-slogan {
  font-size: 18px;
  line-height: 1.6;
  margin: 0 0 8px 0;
  opacity: 0.95;
}

/* 右侧表单 */
.login-form {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: clamp(24px, 5vw, 72px);
  background: #fff;
}

.form-title {
  font-size: 32px;
  font-weight: 700;
  color: #303133;
  margin: 0 0 12px 0;
}

.form-subtitle {
  font-size: 14px;
  color: var(--el-text-color-secondary);
  margin: 0 0 32px 0;
}

.login-form-body {
  width: 100%;
  max-width: 400px;
}

.login-form-body :deep(.el-form-item) {
  margin-bottom: 20px;
}

.login-form-body :deep(.el-input__wrapper) {
  border-radius: 8px;
  padding: 8px 12px;
}

.copyright {
  margin-top: 36px;
  text-align: center;
  font-size: 12px;
  color: #606266; /* 12px 小字需 4.5:1：原 #c0c4cc 在 #f5f7fa 上只有 1.63 */
}

@media (max-width: 768px) {
  .admin-login { flex-direction: column; min-height: 100dvh; }
  .login-cover { width: 100%; }
  .cover-content { padding: 22px; text-align: center; }
  .cover-brand h1 { font-size: 22px; margin-bottom: 6px; }
  .cover-slogan { font-size: 14px; margin: 0; }
  .form-title { font-size: 26px; }
  .login-form-body :deep(.el-input__inner) { font-size: 16px; }
}
</style>
