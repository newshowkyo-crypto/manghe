/**
 * PWA 配置
 * 包含：manifest、Service Worker、离线壳、缓存策略
 * 安全约束：不缓存私人资产、不伪交易
 */

export const PWA_CONFIG = {
  // Manifest 配置
  manifest: {
    name: 'V6MAX',
    short_name: 'V6MAX',
    description: 'V6MAX - 盲盒娱乐应用',
    theme_color: '#FFA933',
    background_color: '#EAEEFF',
    display: 'standalone',
    orientation: 'portrait',
    scope: '/',
    start_url: '/',
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },

  // Service Worker 配置
  workbox: {
    // 预缓存：仅缓存静态资源（HTML/CSS/JS/字体/图标）
    globPatterns: [
      '**/*.{js,css,html,svg,png,ico,woff,woff2,ttf,eot}',
    ],
    globIgnores: [
      // 不缓存：大图片目录（通过代理访问）
      '**/assets/images/**',
      // 不缓存：包含个人数据的页面
      '**/My.vue',
      '**/Balance.vue',
      '**/Warehouse.vue',
      '**/OpenBox.vue',
      // 不缓存：API响应
      '**/api/**',
    ],
    // 运行时缓存策略
    runtimeCaching: [
      {
        // 图片缓存（静态资源，非私人资产）
        urlPattern: /^https:\/\/.*\.(png|jpg|jpeg|gif|webp|svg)$/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'images',
          expiration: {
            maxEntries: 100,
            maxAgeSeconds: 7 * 24 * 60 * 60, // 7天
          },
        },
      },
      {
        // 字体缓存
        urlPattern: /^https:\/\/.*\.(woff|woff2|ttf|eot)$/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'fonts',
          expiration: {
            maxEntries: 50,
            maxAgeSeconds: 30 * 24 * 60 * 60, // 30天
          },
        },
      },
      {
        // API 缓存（仅GET，且不缓存敏感数据）
        urlPattern: /^https?:\/\/.*\/api\/(?!member|order|payment|withdraw).*/i,
        handler: 'NetworkFirst',
        options: {
          cacheName: 'api-cache',
          expiration: {
            maxEntries: 50,
            maxAgeSeconds: 5 * 60, // 5分钟
          },
          networkTimeoutSeconds: 10,
        },
      },
    ],
    // 离线壳
    navigateFallback: '/offline.html',
    // 不清理旧缓存
    cleanupOutdatedCaches: true,
    // 跳过等待
    skipWaiting: true,
    // 客户端立即接管
    clientsClaim: true,
  },

  // 离线页面配置
  offlinePage: {
    title: '离线模式',
    message: '您当前处于离线状态，部分功能可能无法使用',
    retryText: '重试',
  },

  // 更新提示配置
  updatePrompt: {
    enabled: true,
    message: '发现新版本，是否立即更新？',
    confirmText: '更新',
    cancelText: '稍后',
  },
}

export default PWA_CONFIG
