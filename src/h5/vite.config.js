import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'
import path from 'path'
import fs from 'node:fs'

const ports = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../config/ports.json'), 'utf8'))
const group = ports[process.env.V6_PROFILE || 'dev']
if (!group) throw new Error('Unknown V6_PROFILE')
// Bundle chunks also live under /assets; only proxy project media directories.
const proxy = Object.fromEntries(['/api', '/uploads', '^/assets/(?:admin|data|h5|images|placeholders|raw|runs|uploads)/'].map(prefix => [prefix, {
  target: process.env.API_PROXY_TARGET || `http://127.0.0.1:${group.api}`,
  changeOrigin: true,
}]))

// https://vite.dev/config/
export default defineConfig({
  // LOOP-K N23（G-91）：旧玩法开关经 define 注入 import.meta.env（Vite 只把 VITE_ 前缀变量交给 import.meta.env）
  define: {
    'import.meta.env.V6_LEGACY_GAMEPLAY': JSON.stringify(process.env.V6_LEGACY_GAMEPLAY || ''),
  },
  plugins: [
    vue(),
    // N39（G-92）：站点对外地址只有 PUBLIC_BASE_URL 一个配置——构建期替换 index.html 里的 %PUBLIC_BASE_URL%
    //（分享标签的绝对地址）；未设置时回落成根相对路径。不另设同义变量。
    {
      name: 'public-base-url',
      transformIndexHtml(html) {
        return html.replaceAll('%PUBLIC_BASE_URL%', process.env.PUBLIC_BASE_URL || '');
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.svg', 'icons/*.png', 'offline.html'], // N36：favicon.svg 从不存在，已从清单移除；share/ 由 N39 另行处理
      manifest: {
        // 对外名称沿用 index.html 既有的 apple-mobile-web-app-title（二开定名）；上游 "V6MAX" 仅是基座代号
        name: 'Caja Misteriosa MX',
        short_name: 'Caja MX',
        description: 'Caja misteriosa con premios reales · probabilidades transparentes · retiro vía SPEI',
        lang: 'es-MX',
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
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2,ttf,eot}'],
        globIgnores: [
          '**/assets/images/**',
          // 奖品原图不进首访预缓存：46 张 PNG 约 6.4MB，占预缓存七成，而首页 / 商店并不展示它们；
          // 访问时走下方 runtimeCaching 的 images 缓存（CacheFirst）
          '**/assets/mx/goods/**',
          // 不缓存私人页面
          '**/My.vue',
          '**/Balance.vue',
          '**/Warehouse.vue',
          '**/OpenBox.vue',
        ],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.(png|jpg|jpeg|gif|webp|svg)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 7 * 24 * 60 * 60,
              },
            },
          },
          {
            urlPattern: /^https:\/\/.*\.(woff|woff2|ttf|eot)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
        ],
        // R19-03: 导航 fallback 到 index.html（应用壳），而非 offline.html
        // 离线时由客户端路由处理，显示应用内离线提示
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/admin(?:\/|$)/, /\/api\//, /\/uploads\//, /\/assets\//],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
      devOptions: {
        enabled: false,
        type: 'module',
      },
    }),
    // 排除 public/assets 大型图片目录
    {
      name: 'exclude-public-assets',
      closeBundle() {
        const assetsDir = path.resolve(__dirname, 'dist/assets/images');
        if (fs.existsSync(assetsDir)) {
          fs.rmSync(assetsDir, { recursive: true, force: true });
          console.log('Removed large assets/images directory from build');
        }
      },
    },
  ],
  server: {
    port: group.h5,
    strictPort: true,
    proxy,
  },
  preview: { port: group.h5, strictPort: true, proxy },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/vue') || id.includes('node_modules/@vue')) return 'vendor-vue';
          if (id.includes('node_modules/vant')) return 'vendor-vant';
          if (id.includes('node_modules/axios')) return 'vendor-axios';
          if (id.includes('node_modules/vue-i18n')) return 'vendor-i18n';
          if (id.includes('node_modules/pinia')) return 'vendor-pinia';
          return null;
        },
      },
    },
    chunkSizeWarningLimit: 1000,
    reportCompressedSize: false,
  },
  // 保留public目录用于PWA图标和离线页面
  publicDir: 'public',
})
