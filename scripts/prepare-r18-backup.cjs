#!/usr/bin/env node
// Create a fresh SQLite consistent copy from a read-only source. Never writes the source.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('../src/api/node_modules/better-sqlite3');
const crypto = require('crypto');
const source = path.resolve(process.argv[2]);
const target = path.resolve(process.argv[3]);
if (!source || !target) throw new Error('Usage: prepare-r18-backup.cjs SOURCE TARGET');
if (fs.existsSync(target)) throw new Error(`Target already exists: ${target}`);
const src = new Database(source, { readonly: true, fileMustExist: true });
const integrity = src.pragma('integrity_check');
if (!Array.isArray(integrity) || integrity.length !== 1 || integrity[0].integrity_check !== 'ok') throw new Error('Source integrity_check failed');
src.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
const sourceQuery = src.prepare('SELECT COUNT(*) c FROM member').get().c;
src.close();
const dst = new Database(target, { readonly: true });
const dstIntegrity = dst.pragma('integrity_check');
const dstTables = dst.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get().c;
const dstMembers = dst.prepare('SELECT COUNT(*) c FROM member').get().c;
dst.close();
const report = { source, target, source_integrity: integrity[0].integrity_check, destination_integrity: dstIntegrity[0].integrity_check, tables: dstTables, source_member_count: sourceQuery, destination_member_count: dstMembers, target_sha256: crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex'), source_bytes_read_only: true };
if (report.source_integrity !== 'ok' || report.destination_integrity !== 'ok' || report.tables === 0 || report.source_member_count !== report.destination_member_count) throw new Error('Consistent backup verification failed');
console.log(JSON.stringify(report));
