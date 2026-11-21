import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const planPath = path.resolve(__dirname, '../../../assets/runs/r5-e-batch-v2/plan.json');
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));

const goodsIds = plan.plan.map(p => p.goods_id);
console.log('Plan goods_ids:', goodsIds.slice(0, 10));
console.log('Total:', goodsIds.length);

const apiDir = path.resolve(__dirname, '../../api');
const Database = require(path.join(apiDir, 'node_modules', 'better-sqlite3'));
const db = new Database(path.resolve(__dirname, '../../../database/v6max.db'), { readonly: true });

const existing = db.prepare('SELECT id FROM blind_box_goods WHERE id IN (' + goodsIds.join(',') + ')').all();
console.log('Existing in DB:', existing.length);
console.log('First 10 existing:', existing.slice(0, 10).map(r => r.id));

// 检查不存在的
const existingIds = new Set(existing.map(r => r.id));
const missing = goodsIds.filter(id => !existingIds.has(id));
console.log('Missing:', missing.length);
console.log('Missing IDs:', missing.slice(0, 20));

db.close();
