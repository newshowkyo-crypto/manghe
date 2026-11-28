<template>
  <div class="page not-found-page">
    <van-nav-bar :title="$t('notFound.title')" />
    <van-empty image="error" :description="$t('notFound.description')">
      <van-button type="primary" round to="/">{{ $t('notFound.go_home') }}</van-button>
    </van-empty>
  </div>
</template>

<script setup>
// LOOP-N N03：404 兜底页——未匹配路径（如错误深链 /myOrders）不再静默空渲染。
// 不需要登录（不在 needAuth 名单）；游客/登录态一致显示。
</script>

<style scoped>
.not-found-page { min-height: 100vh; display: flex; flex-direction: column; }
.not-found-page :deep(.van-empty) { flex: 1; }
</style>
