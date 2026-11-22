// L02：GeoIP 修正回归——Telmex 样本不再误判 BR + 精确 CIDR 文件机制
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { geoip, matchCidr, _resetCidrCache } = require('../services/fx-sync');

function mkReq(headers, ip) { return { headers, ip }; }
function runGeoip(req) {
  const res = {};
  geoip(req, res, () => { res.called = true; });
  return req.geoCountry;
}

test('L02：Telmex/墨西哥常见段无头无 CIDR → MX（不再误判 BR）', () => {
  delete process.env.GEOIP_CIDR_FILE;
  _resetCidrCache();
  for (const ip of ['187.214.245.1', '189.171.165.1', '201.141.108.1', '2806:103e:5::1']) {
    assert.strictEqual(runGeoip(mkReq({}, ip)), 'MX', ip);
  }
});

test('L02：BR 拦截改走 X-Geo-Country 注入头（region-policy 红线不变）', () => {
  delete process.env.GEOIP_CIDR_FILE;
  _resetCidrCache();
  assert.strictEqual(runGeoip(mkReq({ 'x-geo-country': 'BR' }, '1.2.3.4')), 'BR');
  assert.strictEqual(runGeoip(mkReq({ 'x-forwarded-for': '88.1.1.1' }, '88.1.1.1')), 'MX');
});

test('L02：GEOIP_CIDR_FILE 精确段命中 → BR；未命中 → MX', () => {
  const f = path.join(os.tmpdir(), 'geoip-cidr-' + Date.now() + '.json');
  fs.writeFileSync(f, JSON.stringify([
    { cidr: '10.99.0.0/16', country: 'BR' },
    { cidr: '10.100.5.0/24', country: 'AR' },
    { cidr: '2806:103e::/32', country: 'MX' },
  ]));
  process.env.GEOIP_CIDR_FILE = f;
  _resetCidrCache();
  try {
    assert.strictEqual(runGeoip(mkReq({}, '10.99.1.2')), 'BR');       // /16 命中
    assert.strictEqual(runGeoip(mkReq({}, '10.100.5.77')), 'AR');     // /24 命中
    assert.strictEqual(runGeoip(mkReq({}, '10.100.6.77')), 'MX');     // /24 外
    assert.strictEqual(runGeoip(mkReq({}, '10.98.1.2')), 'MX');       // 未命中
    assert.strictEqual(runGeoip(mkReq({}, '2806:103e:5::1')), 'MX');  // IPv6 前缀命中
    assert.strictEqual(matchCidr('10.99.1.2', [{ cidr: '10.99.0.0/16', country: 'BR' }]), 'BR');
    assert.strictEqual(matchCidr('10.99.1.2', [{ cidr: '10.99.0.0/16', country: 'BR' }, { cidr: '10.99.2.0/24', country: 'PE' }]), 'BR');
  } finally {
    delete process.env.GEOIP_CIDR_FILE;
    _resetCidrCache();
    fs.rmSync(f, { force: true });
  }
});

test('L02：坏 CIDR 文件/不存在文件 → 不崩，默认 MX', () => {
  process.env.GEOIP_CIDR_FILE = path.join(os.tmpdir(), 'no-such-cidr-' + Date.now() + '.json');
  _resetCidrCache();
  try {
    assert.strictEqual(runGeoip(mkReq({}, '187.214.245.1')), 'MX');
    const bad = path.join(os.tmpdir(), 'geoip-bad-' + Date.now() + '.json');
    fs.writeFileSync(bad, '{not json');
    process.env.GEOIP_CIDR_FILE = bad;
    _resetCidrCache();
    assert.strictEqual(runGeoip(mkReq({}, '187.214.245.1')), 'MX');
  } finally {
    delete process.env.GEOIP_CIDR_FILE;
    _resetCidrCache();
  }
});
