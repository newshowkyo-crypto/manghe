<template>
  <div class="admin-login">
    <!-- 左侧封面 -->
    <div class="login-cover">
      <div class="cover-content">
        <div class="cover-brand">
          <h1>Caja Misteriosa MX</h1>
        </div>
        <p class="cover-slogan">Cajas misteriosas con premios reales.</p>
        
      </div>
    </div>

    <!-- 右侧登录表单 -->
    <div class="login-form">
      <h2 class="form-title">Bienvenido de nuevo</h2>
      <p class="form-subtitle">Escribe tu usuario y contraseña para entrar</p>

      <el-form :model="form" class="login-form-body" @submit.prevent="handleLogin">
        <el-form-item>
          <el-input
            v-model="form.username"
            placeholder="Usuario"
            size="large"
            :prefix-icon="User"
          />
        </el-form-item>
        <el-form-item>
          <el-input
            v-model="form.password"
            type="password"
            placeholder="Contraseña"
            size="large"
            show-password
            :prefix-icon="Lock"
          />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="form.remember">Mantener la sesión en este dispositivo</el-checkbox>
        </el-form-item>
        <el-button
          type="primary"
          size="large"
          :loading="loading"
          style="width: 100%"
          @click="handleLogin"
        >
          Entrar
        </el-button>
      </el-form>

      <p class="copyright">© 2026 Caja Misteriosa MX. Todos los derechos reservados.</p>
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
    ElMessage.warning('Escribe tu usuario y contraseña')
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
      ElMessage.success('Sesión iniciada')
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

/* 左侧封面 */
.login-cover {
  width: 953px;
  height: 100vh;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.cover-content {
  padding: 80px;
  color: #fff;
}

.cover-brand h1 {
  font-size: 48px;
  font-weight: 700;
  margin: 0 0 20px 0;
}

.cover-slogan {
  font-size: 18px;
  line-height: 1.6;
  margin: 0 0 8px 0;
  opacity: 0.95;
}

.cover-slogan-en {
  font-size: 14px;
  line-height: 1.6;
  margin: 0;
  opacity: 0.8;
}

/* 右侧表单 */
.login-form {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
}

.form-title {
  font-size: 32px;
  font-weight: 700;
  color: #303133;
  margin: 0 0 12px 0;
}

.form-subtitle {
  font-size: 14px;
  color: #909399;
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
  position: absolute;
  bottom: 20px;
  font-size: 12px;
  color: #c0c4cc;
}

/* 响应式 */
@media (max-width: 1200px) {
  .login-cover {
    width: 50%;
  }
}

@media (max-width: 768px) {
  .login-cover {
    display: none;
  }
}
</style>
