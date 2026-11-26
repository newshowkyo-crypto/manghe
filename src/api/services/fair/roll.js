// source: reference/fair-core/packages/fair-core/src/roll.ts（程序化转译 TS→CommonJS，逻辑未改；转译后以 roll.spec.ts 3 组固定向量验证零偏差）
// 可复算开奖内核：ticket = uint(HMAC_SHA256(serverSeed, `${clientSeed}:${nonce}`) 前 8 字节大端) % 1e8 + 1。
// 纯函数、零依赖、零平台 API（自带 SHA-256 / HMAC），Node 与浏览器均可复算同一结果。

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_H0 = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const HMAC_BLOCK_SIZE = 64;
const TICKET_MODULUS = 100000000n;
const TICKET_MAX = 100000000;

function utf8Bytes(text) {
  const bytes = [];
  for (const char of text) {
    const cp = char.codePointAt(0);
    if (cp === undefined) {
      continue;
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f));
    } else {
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return Uint8Array.from(bytes);
}

function rotr(x, bits) {
  return ((x >>> bits) | (x << (32 - bits))) >>> 0;
}

function sha256(message) {
  const h = new Uint32Array(SHA256_H0);
  const total = Math.ceil((message.length + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(message);
  buf[message.length] = 0x80;
  const view = new DataView(buf.buffer);
  const bitLength = message.length * 8;
  view.setUint32(total - 8, Math.floor(bitLength / 4294967296), false);
  view.setUint32(total - 4, bitLength >>> 0, false);

  const w = new Uint32Array(64);
  for (let block = 0; block < total; block += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(block + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3];
    let e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  const digest = new Uint8Array(32);
  const digestView = new DataView(digest.buffer);
  for (let i = 0; i < 8; i++) {
    digestView.setUint32(i * 4, h[i], false);
  }
  return digest;
}

function hmacSha256(key, message) {
  let normalized = key;
  if (normalized.length > HMAC_BLOCK_SIZE) {
    normalized = sha256(normalized);
  }
  const block = new Uint8Array(HMAC_BLOCK_SIZE);
  block.set(normalized);
  const inner = new Uint8Array(HMAC_BLOCK_SIZE + message.length);
  const outer = new Uint8Array(HMAC_BLOCK_SIZE + 32);
  for (let i = 0; i < HMAC_BLOCK_SIZE; i++) {
    inner[i] = block[i] ^ 0x36;
    outer[i] = block[i] ^ 0x5c;
  }
  inner.set(message, HMAC_BLOCK_SIZE);
  outer.set(sha256(inner), HMAC_BLOCK_SIZE);
  return sha256(outer);
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

function computeTicket(input) {
  const mac = hmacSha256(utf8Bytes(input.serverSeed), utf8Bytes(`${input.clientSeed}:${input.nonce}`));
  const head = bytesToHex(mac).slice(0, 16);
  const n = BigInt(`0x${head}`);
  return Number(n % TICKET_MODULUS) + 1;
}

function commitServerSeed(serverSeed) {
  return bytesToHex(sha256(utf8Bytes(serverSeed)));
}

function verifyRoll(input, expectedTicket) {
  return computeTicket(input) === expectedTicket;
}

function resolveItem(ticket, ranges) {
  if (!Number.isInteger(ticket) || ticket < 1 || ticket > TICKET_MAX) {
    throw codedError('ERR_TICKET_RANGE', `ERR_TICKET_RANGE: el ticket ${ticket} está fuera de rango; debe ser un entero en 1..${TICKET_MAX}`);
  }
  const ordered = [...ranges].sort((a, b) => a.from - b.from);
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].from <= ordered[i - 1].to) {
      throw codedError(
        'ERR_RANGE_OVERLAP',
        `ERR_RANGE_OVERLAP: [${ordered[i - 1].from}, ${ordered[i - 1].to}] se solapa con [${ordered[i].from}, ${ordered[i].to}]`,
      );
    }
  }
  for (const range of ordered) {
    if (ticket >= range.from && ticket <= range.to) {
      return range.itemId;
    }
  }
  throw codedError('ERR_RANGE_MISS', `ERR_RANGE_MISS: el ticket ${ticket} no cae en ningún intervalo`);
}

// J05 verify 用：与 computeTicket 同源（同一 HMAC-SHA256）的完整 64 hex 摘要导出。
function hmacDigest(serverSeed, clientSeed, nonce) {
  return bytesToHex(hmacSha256(utf8Bytes(serverSeed), utf8Bytes(`${clientSeed}:${nonce}`)));
}

module.exports = { computeTicket, commitServerSeed, verifyRoll, resolveItem, hmacDigest };
