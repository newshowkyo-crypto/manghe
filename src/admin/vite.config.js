import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import path from 'path'
import fs from 'node:fs'

const ports = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../config/ports.json'), 'utf8'))
const group = ports[process.env.V6_PROFILE || 'dev']
if (!group) throw new Error('Unknown V6_PROFILE')
// Keep /assets/*.js and *.css local to the built frontend.
const proxy = Object.fromEntries(['/api', '/admin', '/uploads', '^/assets/(?:admin|data|h5|images|placeholders|raw|runs|uploads)/'].map(prefix => [prefix, {
  target: process.env.API_PROXY_TARGET || `http://127.0.0.1:${group.api}`,
  changeOrigin: true,
}]))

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
