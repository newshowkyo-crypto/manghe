/**
 * LOOP-Q Q16：DNS/TLS 可视化工作流——DNS 探测（如实 unresolved，无网络不伪造）、
 * 证书材料解析（subject/SAN/有效期/域名匹配函数）、nginx 配置模板（不执行）。
 * 面板不执行真实 DNS 变更/证书安装——install-bundle 与部署代理（Q14）承载执行面。
 */
'use strict';

/** DNS 探测：dns.promises.resolve4/6；失败给稳定错误码。executed_by_panel 恒 false——探测 ≠ 变更。 */
async function dnsProbe(host, { timeoutMs } = {}) {
  const dns = require('dns').promises;
  const t = timeoutMs || 2000;
  try {
    const records = await Promise.race([
      (async () => {
        try { return { a: await dns.resolve4(host) }; }
        catch (e4) {
          try { return { aaaa: await dns.resolve6(host) }; }
          catch { throw e4; }
        }
      })(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), t)),
    ]);
    return { host, resolved: true, records, executed_by_panel: false };
  } catch (err) {
    const timeout = err.message === 'timeout';
    return { host, resolved: false, code: timeout ? 'ERR_DNS_TIMEOUT' : 'ERR_DNS_UNRESOLVED', executed_by_panel: false };
  }
}

/** 证书材料解析：subject/SAN/validTo/days_left + match_domain(host) 谓词 */
function analyzeCertMaterial(certPem) {
  const { X509Certificate } = require('node:crypto');
  const parsed = new X509Certificate(String(certPem || ''));
  let san = [];
  try {
    san = String(parsed.subjectAltName || '').split(',').map((s) => s.trim().replace(/^DNS:/i, '')).filter(Boolean);
  } catch { /* 无 SAN */ }
  const validTo = String(parsed.validTo);
  const days_left = Math.round((new Date(validTo) - Date.now()) / 86400000);
  return {
    subject: String(parsed.subject),
    san,
    valid_to: validTo,
    days_left,
    match_domain: (host) => String(parsed.subject).includes(host) || san.includes(host),
  };
}

/** nginx 配置模板（生成不执行；server_name/proxy_pass/静态根；PEM 路径引用不内嵌） */
function nginxTemplate({ host, port, certDir }) {
  const p = Number(port) || 3000;
  const d = certDir || '/etc/nginx/ssl';
  return [
    'server {',
    '  listen 80;',
    '  server_name ' + host + ';',
    '  return 301 https://$host$request_uri;',
    '}',
    'server {',
    '  listen 443 ssl;',
    '  server_name ' + host + ';',
    '  ssl_certificate     ' + d + '/server-cert.pem;',
    '  ssl_certificate_key ' + d + '/server-key.pem;',
    '  location /api/ { proxy_pass http://127.0.0.1:' + p + '; proxy_set_header Host $host; }',
    '  location /admin/ { proxy_pass http://127.0.0.1:' + p + '; }',
    '  location /assets/ { proxy_pass http://127.0.0.1:' + p + '; }',
    '  location / { root /srv/blindbox/h5-dist; try_files $uri $uri/ /index.html; }',
    '}',
  ].join('\n');
}

module.exports = { dnsProbe, analyzeCertMaterial, nginxTemplate };
