// source: reference/fair-core/packages/fair-core/src/verify.ts（程序化转译，逻辑未改；import→require）

const { commitServerSeed, hmacDigest, resolveItem } = require('./roll');
const { buildRanges } = require('./loot-table');
// provably fair 验证器：seed 三元组 + loot_table 版本快照 -> digest -> ticket -> item 的独立复算链路。
// digest 与 J01 computeTicket 同源（同一 HMAC-SHA256，roll.ts hmacDigest 导出）；区间命中复用 J01/J02。

const TICKET_MODULUS = 100000000n;
const TICKET_SPACE_MAX = 100000000; // 冻结：ticket space = 1..1e8
const HEX64 = /^[0-9a-f]{64}$/;

function codedError(code, message) {
  return Object.assign(new Error(message), { code });
}

function verifyEvidence(ev) {
  const digest = hmacDigest(ev.serverSeed, ev.clientSeed, ev.nonce);
  const head = digest.slice(0, 16);
  const ticket = Number(BigInt(`0x${head}`) % TICKET_MODULUS) + 1;
  const commitMatch = commitServerSeed(ev.serverSeed) === ev.commitHash;
  const inputOk =
    ev.nonce >= 1 &&
    ev.serverSeed.length > 0 &&
    ev.clientSeed.length > 0 &&
    HEX64.test(ev.commitHash) &&
    ev.table.items.length > 0;
  const ranges = inputOk ? buildRanges(ev.table.items) : [];
  const expectedItemId = ranges.length > 0 ? resolveItem(ticket, ranges) : '';
  const passed = inputOk && commitMatch && ticket >= 1 && ticket <= TICKET_SPACE_MAX;
  return { inputOk, commitMatch, digest, ticket, expectedItemId, ranges, passed };
}

function exportEvidenceBundle(ev) {
  const bundle = {
    clientSeed: ev.clientSeed,
    commitHash: ev.commitHash,
    nonce: ev.nonce,
    serverSeed: ev.serverSeed,
    table: {
      createdAt: ev.table.createdAt,
      id: ev.table.id,
      items: ev.table.items.map((item) => ({
        id: item.id,
        name: item.name,
        rarity: item.rarity,
        valueUsd: item.valueUsd,
        weight: item.weight,
      })),
      note: ev.table.note,
      version: ev.table.version,
    },
  };
  try {
    return JSON.stringify(bundle);
  } catch {
    throw codedError('ERR_EVIDENCE_MALFORMED', 'ERR_EVIDENCE_MALFORMED: error al serializar el paquete de evidencia');
  }
}

module.exports = { verifyEvidence, exportEvidenceBundle };
