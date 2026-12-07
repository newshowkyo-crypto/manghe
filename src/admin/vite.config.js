import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import path from 'path'
import fs from 'node:fs'

const ports = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../config/ports.json'), 'utf8'))
const group = ports[process.env.V6_PROFILE || 'dev']
if (!group) throw new Error('Unknown V6_PROFILE')
// Keep /assets/*.js and *.css local to the built frontend.
// U03（LOOP-U）：/assets/mx/**（程序生成的盒封面/商品图/横幅）单一事实源在 h5/public，admin dev 转发到
// H5 dev server（V6_H5_ORIGIN，缺省同 profile 的 h5 端口）预览；生产同域由 h5-dist 直出，无需此代理。
const h5Target = process.env.V6_H5_ORIGIN || `http://127.0.0.1:${group.h5}`
const proxy = {
  ...Object.fromEntries(['/api', '/admin', '/uploads', '^/assets/(?:admin|data|h5|images|placeholders|raw|runs|uploads)/'].map(prefix => [prefix, {
    target: process.env.API_PROXY_TARGET || `http://127.0.0.1:${group.api}`,
    changeOrigin: true,
  }])),
  '^/assets/(?:mx)/': { target: h5Target, changeOrigin: true },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    port: group.admin,
    strictPort: true,
    proxy,
  },
  preview: { port: group.admin, strictPort: true, proxy },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
})
