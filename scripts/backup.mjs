import { backup, DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const directory = resolve('data/backups');
await mkdir(directory, { recursive: true });
const db = new DatabaseSync(process.env.DATABASE_PATH ?? './data/budget.sqlite', { readOnly: true });
const destination = resolve(directory, `budget-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
try { await backup(db, destination); console.info(`Backup saved: ${destination}`); } finally { db.close(); }
