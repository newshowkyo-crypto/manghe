// LOOP-L L10：pm2 进程守护配置。库路径不再出现在本文件（G-90：MX_DB_PATH 由运维环境注入；
// pm2 启动时经 --env 或 shell 环境带入，仓库不写任何库文件路径——受保护目录与生产路径都由部署侧决定）。
module.exports = {
  apps: [{
    name: 'v6max-api',
    script: 'src/api/index.js',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
      // MX_DB_PATH / JWT_SECRET / CORS_ORIGIN / PUBLIC_BASE_URL 等全部由部署环境注入（RUNBOOK §1）
    },
    max_memory_restart: '500M',
    kill_timeout: 12000,            // 优雅停机排空上限（与 index.js SHUTDOWN_TIMEOUT_MS 缺省 10s 对齐+2s 余量）
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
