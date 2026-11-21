module.exports = {
  apps: [{
    name: 'v6max-api',
    script: 'src/api/index.js',
    env: {
      NODE_ENV: 'production',
      DB_PATH: './data/v6max.db',
      PORT: 3000
    },
    max_memory_restart: '500M',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
