#!/usr/bin/env node
/**
 * API重启脚本
 */

const { execSync } = require('child_process');
const path = require('path');

console.log('Restarting API server...');

try {
  execSync(`node ${path.join(__dirname, 'stop.js')}`, { stdio: 'inherit' });
  setTimeout(() => {
    execSync(`node ${path.join(__dirname, 'start.js')}`, { stdio: 'inherit' });
  }, 2000);
} catch (error) {
  console.error('Restart failed:', error);
  process.exit(1);
}
