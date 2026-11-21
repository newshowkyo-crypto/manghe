/**
 * CORS配置
 */

const config = {
  // 允许的源（生产环境必须通过 CORS_ORIGIN 环境变量配置）
  origin: process.env.CORS_ORIGIN || 'http://127.0.0.1:5723,http://127.0.0.1:5174',
  
  // 允许的方法
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  
  // 允许的头部
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'Origin',
  ],
  
  // 暴露的头部
  exposedHeaders: ['Content-Length', 'X-Requested-With'],
  
  // 允许凭证
  credentials: true,
  
  // 预检请求缓存时间
  maxAge: 86400,
};

module.exports = config;
