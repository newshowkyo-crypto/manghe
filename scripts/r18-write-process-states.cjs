#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const evidence = path.resolve(process.argv[2]);
if (!evidence) throw new Error('Usage: r18-write-process-states.cjs EVIDENCE_DIR');
const roles = ['api', 'h5', 'admin'];
const states = Object.fromEntries(roles.map(role => [role, JSON.parse(fs.readFileSync(path.join(evidence, `${role}-state.json`), 'utf8'))]));
fs.writeFileSync(path.join(evidence, 'process-states.json'), JSON.stringify(states, null, 2) + '\n');
console.log(path.join(evidence, 'process-states.json'));
