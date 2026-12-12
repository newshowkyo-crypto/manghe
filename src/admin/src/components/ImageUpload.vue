<template>
  <div class="image-upload">
    <el-upload
      :auto-upload="false"
      :show-file-list="false"
      accept="image/jpeg,image/png,image/webp,image/gif"
      :on-change="onChange"
    >
      <div v-if="modelValue" class="preview-box">
        <el-image :src="modelValue" alt="当前图片预览" style="width: 100px; height: 100px" fit="cover" :preview-src-list="[modelValue]" preview-teleported />
        <div class="preview-actions">
          <el-button size="small" @click.stop="triggerReplace">替换</el-button>
          <el-button size="small" type="danger" @click.stop="clearValue">删除</el-button>
        </div>
      </div>
      <el-button v-else type="primary" plain>选择图片</el-button>
    </el-upload>
    <small class="upload-hint">JPG、PNG、WebP 或 GIF，最大 5 MB</small>
    <el-input v-model="inner" aria-label="图片地址" placeholder="或粘贴 /uploads/… 图片地址" size="small" style="margin-top: 6px" clearable @input="emitValue" />
    <div v-if="hint" class="upload-hint" role="status">{{ hint }}</div>
  </div>
</template>

<script setup>
// U07（LOOP-U）：后台图片上传——真实走 POST /admin/upload/image（adminAuth+create 权限），
// 保存后以服务器返回的 /uploads/... URL 回填；失败保留原值并给出中文原因；支持替换与删除（清空）。
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../utils/api'

const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])
const inner = ref(props.modelValue)
const hint = ref('')

watch(() => props.modelValue, (v) => { inner.value = v || '' })

function emitValue() { emit('update:modelValue', inner.value || '') }

function triggerReplace() { /* el-upload 内部按钮点击即触发选文件；替换=重新上传 */ }

function clearValue() {
  inner.value = ''
  emit('update:modelValue', '')
  ElMessage.success('已清除图片（保存后生效）')
}

function reasonOf(res) {
  const msg = String(res?.msg || '')
  if (msg.includes('límite') || msg.includes('límite de tamaño') || msg.includes('5 MB')) return '文件超过 5MB 限制'
  if (msg.includes('Tipo de archivo')) return '文件类型不支持（仅 jpg/png/webp/gif）'
  if (msg.includes('no válido')) return '文件内容校验失败（可能不是真实图片）'
  return '上传失败，已保留原图'
}

async function onChange(file) {
  const previous = props.modelValue || ''
  if (file.raw.size > 5 * 1024 * 1024) {
    ElMessage.warning('文件超过 5MB 限制，未上传')
    return
  }
  hint.value = '正在上传…'
  try {
    const fd = new FormData()
    fd.append('file', file.raw)
    const res = await api.post('/upload/image', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
    if (res.code === 200 && res.data?.url) {
      inner.value = res.data.url
      emit('update:modelValue', res.data.url)
      hint.value = '上传成功：' + res.data.url
      ElMessage.success('图片已上传（保存表单后生效）')
    } else {
      inner.value = previous
      emit('update:modelValue', previous)
      hint.value = ''
      ElMessage.warning(reasonOf(res))
    }
  } catch (e) {
    inner.value = previous
    emit('update:modelValue', previous)
    hint.value = ''
    ElMessage.warning('上传失败（网络或权限），已保留原图')
  }
}
</script>

<style scoped>
.image-upload { width: 100%; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
.preview-box { position: relative; display: inline-block; }
.preview-actions { margin-top: 4px; display: flex; gap: 4px; }
.upload-hint { font-size: 12px; color: var(--el-text-color-secondary); margin-top: 6px; line-height: 1.5; overflow-wrap: anywhere; }
</style>
