<template>
  <router-view />
  <PwaUpdatePrompt />
  <PwaInstallPrompt />
  <WelcomeStack />
  <OnboardingHost />
  <FlashAlert />
</template>

<script setup>
</script>

<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #f5f5f5;
  color: #333;
}
#app {
  max-width: 500px;
  margin: 0 auto;
  min-height: 100vh;
}
</style>
