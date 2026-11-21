<template>
  <div class="recharge-redirect"></div>
</template>

<script>
// K04 兼容：旧充值页路由保留，入口重定向 MX 支付页 /pay/mx
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

export default {
  name: 'RechargeRedirect',
  setup() {
    const router = useRouter()
    onMounted(() => router.replace('/pay/mx'))
    return {}
  },
}
</script>
