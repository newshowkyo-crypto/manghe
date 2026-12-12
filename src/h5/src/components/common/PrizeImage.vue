<template>
  <img :src="image" :class="{ 'prize-illustration': image !== src }" alt=""
    :loading="eager ? 'eager' : 'lazy'" decoding="async" @error="failed = true" />
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { prizeIllustration } from '../../utils/mx-assets'

const props = defineProps({ src: String, name: String, eager: Boolean })
const failed = ref(false)
watch(() => props.src, () => { failed.value = false })
const image = computed(() => {
  if (props.src && !failed.value) return props.src
  return prizeIllustration(props.name)
})
</script>

<style scoped>
.prize-illustration { background: white; object-fit: contain; padding: 4px; }
</style>
