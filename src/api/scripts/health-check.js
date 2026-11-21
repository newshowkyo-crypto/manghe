#!/usr/bin/env node
/**
 * 健康检查脚本
 */

const http = require('http');

const API_PORT = process.env.PORT || 3300;

function checkHealth() {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: API_PORT,
      path: '/api/health',
      method: 'GET',
      timeout: 5000,
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200) {
          resolve({ status: 'healthy', data: JSON.parse(data) });
        } else {
          reject(new Error(`Health check failed with status ${res.statusCode}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Health check timeout'));
    });

    req.end();
  });
}

async function main() {
  console.log(`Checking API health on port ${API_PORT}...`);
  
  try {
    const result = await checkHealth();
    console.log('✅ API is healthy');
    console.log('Response:', JSON.stringify(result.data, null, 2));
    process.exit(0);
  } catch (error) {
    console.error('❌ API health check failed:', error.message);
    process.exit(1);
  }
}

main();
