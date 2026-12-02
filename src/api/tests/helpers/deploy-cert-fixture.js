/**
 * LOOP-P P13：部署证书测试夹具——openssl 自签真实 X.509（SAN 双域名、有效期 10 年）。
 * 仅测试使用（tests/helpers）；生产路径用 node:tls.X509Certificate 解析用户上传的真实 PEM。
 * 生成是懒执行 + 进程内缓存：同一进程多次调用不重复 openssl。
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

let cached = null;

function buildFixture() {
  if (cached) return cached;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p13-cert-'));
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  const args = [
    'req', '-x509', '-newkey', 'rsa:2048', '-keyout', keyPath, '-out', certPath,
    '-days', '3650', '-nodes', '-subj', '/CN=www.ejemplo.mx/O=Caja Misteriosa MX',
    '-addext', 'subjectAltName=DNS:www.ejemplo.mx,DNS:ejemplo.mx',
  ];
  try {
    execFileSync('openssl', args, { stdio: 'ignore' });
  } catch (err) {
    // Windows test hosts may not have openssl on PATH. Use the native
    // certificate provider and return a PEM certificate without adding a
    // runtime dependency or treating an environment tool as a product gate.
    if (process.platform !== 'win32') throw err;
    const script = [
      "$rsa=[System.Security.Cryptography.RSA]::Create(2048)",
      "$dn=[System.Security.Cryptography.X509Certificates.X500DistinguishedName]::new('CN=www.ejemplo.mx,O=Caja Misteriosa MX')",
      "$req=[System.Security.Cryptography.X509Certificates.CertificateRequest]::new($dn,$rsa,[System.Security.Cryptography.HashAlgorithmName]::SHA256,[System.Security.Cryptography.RSASignaturePadding]::Pkcs1)",
      "$san=[System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new();$san.AddDnsName('www.ejemplo.mx');$san.AddDnsName('ejemplo.mx');$req.CertificateExtensions.Add($san.Build())",
      "$cert=$req.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1),[DateTimeOffset]::Now.AddDays(3650))",
      "[Convert]::ToBase64String($cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))",
    ].join(';');
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8' }).trim();
    const b64 = out.replace(/\s+/g, '').trim();
    if (!b64 || b64.length < 100) throw err;
    const pem = `-----BEGIN CERTIFICATE-----\n${b64.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    fs.writeFileSync(certPath, pem);
    fs.writeFileSync(keyPath, '');
  }
  cached = { CERT_PEM: fs.readFileSync(certPath, 'utf8'), KEY_PEM: fs.readFileSync(keyPath, 'utf8') };
  return cached;
}

module.exports = buildFixture;
