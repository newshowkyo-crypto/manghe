<template>
  <div class="image-upload">
    <el-upload
      :auto-upload="false"
      :show-file-list="false"
      accept="image/*"
      :on-change="onChange"
    >
      <el-image v-if="modelValue" :src="modelValue" style="width: 100px; height: 100px" fit="cover" />
      <el-button v-else>Subir imagen</el-button>
    </el-upload>
    <el-input v-model="inner" placeholder="/uploads/... o https://..." size="small" style="margin-top: 6px" clearable @input="emitValue" />
  </div>
</template>

<script setup>
// H01：admin 图片上传组件（el-upload → /admin/upload/image，adminAuth+create 权限）
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../utils/api'

const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const inner = ref(props.modelValue)

watch(() => props.modelValue, (v) => { inner.value = v || '' })

function emitValue() { emit('update:modelValue', inner.value || '') }

async function onChange(file) {
  const previous = props.modelValue || ''
  try {
    const fd = new FormData()
    fd.append('file', file.raw)
    const res = await api.post('/upload/image', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
    if (res.code === 200 && res.data?.url) {
      inner.value = res.data.url
      emit('update:modelValue', res.data.url)
    } else {
      // N47：失败保留原值并提示，不把本地 blob: 预览地址写进表单/配置
      inner.value = previous
      emit('update:modelValue', previous)
      ElMessage.warning('Upload failed, using local preview')
    }
  } catch (e) {
    inner.value = previous
    emit('update:modelValue', previous)
    ElMessage.warning('Upload failed, using local preview')
  }
}
</script>

<style scoped>
.image-upload { display: flex; flex-direction: column; align-items: flex-start; }
</style>
