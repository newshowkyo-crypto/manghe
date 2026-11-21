#!/usr/bin/env node
// Write the current run's bootstrap registration into its own evidence directory only.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('crypto');
const evidenceDir = path.resolve(process.argv[2]);
const payload = JSON.parse(process.argv[3]);
if (!evidenceDir || !payload) throw new Error('Usage: write-r18-bootstrap.cjs EVIDENCE_DIR JSON');
const file = path.join(evidenceDir, 'bootstrap.json');
if (fs.existsSync(file)) throw new Error(`Bootstrap already exists: ${file}`);
const runId = payload.run_id;
const profile = payload.profile;
const ports = payload.ports;
const destination = payload.destination;
if (!runId || !profile || !ports || !destination) throw new Error('Missing run_id, profile, ports, or destination');
const portSet = [ports.api, ports.h5, ports.admin];
if (portSet.some(p => !Number.isInteger(p) || p < 1024 || p > 65535) || new Set(portSet).size !== 3) throw new Error('Invalid port group');
const stat = fs.statSync(destination);
const bootstrap = {
  run_id: runId,
  profile,
  ports,
  destination: fs.realpathSync(destination),
  destination_initial_sha256: crypto.createHash('sha256').update(fs.readFileSync(destination)).digest('hex'),
  destination_initial_bytes: stat.size,
  consistent_backup: payload.consistent_backup === true,
  source: payload.source || null,
  created_at: new Date().toISOString(),
};
fs.writeFileSync(file, JSON.stringify(bootstrap, null, 2) + '\n');
console.log(file);
