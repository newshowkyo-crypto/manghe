import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import path from 'path'
import fs from 'node:fs'

const ports = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../config/ports.json'), 'utf8'))
const group = ports[process.env.V6_PROFILE || 'dev']
if (!group) throw new Error('Unknown V6_PROFILE')
// Keep /assets/*.js and *.css local to the built frontend.
// U03/U07（LOOP-U）：/assets/mx/**（程序生成的盒封面/商品图/横幅）单一事实源在 h5/public，
// admin dev 用本地静态中间件直接服务该目录（不依赖 H5 dev server 是否在跑）；生产同域由 h5-dist 直出。
const h5PublicDir = path.resolve(__dirname, '../h5/public')
const proxy = Object.fromEntries(['/api', '/admin', '/uploads', '^/assets/(?:admin|data|h5|images|placeholders|raw|runs|uploads)/'].map(prefix => [prefix, {
  target: process.env.API_PROXY_TARGET || `http://127.0.0.1:${group.api}`,
  changeOrigin: true,
}]))

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_ADMIN_BASE || '/',
  plugins: [
    vue(),
    {
      // echarts 按需注册（上线前性能优化）：把包名 'echarts' 精确指到 build/echarts-entry.js，只打包仪表盘用到的图表与组件。
      // 页面源码里的 `import * as echarts from 'echarts'` 保持原样（admin-stats 测试按固定的依赖桩装载 Dashboard.vue）。
      // 用精确匹配的 resolveId 钩子而不是 alias：alias 按前缀匹配，会把入口文件内部的 'echarts/core' 等子路径也改写掉。
      name: 'admin-echarts-on-demand',
      enforce: 'pre',
      resolveId(source) {
        if (source === 'echarts') return path.resolve(__dirname, 'build/echarts-entry.js')
      },
    },
    {
      name: 'serve-h5-public-mx-assets',
      apply: 'serve',
      configureServer(server) {
        // /assets/mx/** → h5/public/assets/mx（U07：盒封面/商品图预览不依赖 H5 dev server）
        server.middlewares.use('/assets/mx', (req, res, next) => {
          const rel = decodeURIComponent(req.url.replace(/^\//, ''))
          const abs = path.join(h5PublicDir, 'assets', 'mx', rel)
          if (!abs.startsWith(path.join(h5PublicDir, 'assets', 'mx'))) { res.statusCode = 403; return res.end() }
          fs.readFile(abs, (err, buf) => {
            if (err) { res.statusCode = 404; return res.end('not found') }
            const ext = path.extname(abs).toLowerCase()
            const mimes = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json' }
            res.setHeader('Content-Type', mimes[ext] || 'application/octet-stream')
            res.setHeader('Cache-Control', 'public, max-age=604800')
            res.end(buf)
          })
        })
      },
    },
  ],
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
