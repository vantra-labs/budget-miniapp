import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { applyAction, emptyState, stateSchema, type Action, type BudgetState } from '../shared/model.js';

const stored = z.object({ state: z.string(), revision: z.number().int() });
export class ConflictError extends Error {}
export class BudgetStore {
  readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS budgets (owner TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);`);
  }
  read(owner: string): { data: BudgetState; revision: number } {
    this.db.prepare('INSERT OR IGNORE INTO budgets(owner,state) VALUES (?,?)').run(owner, JSON.stringify(emptyState()));
    const row = stored.parse(this.db.prepare('SELECT state,revision FROM budgets WHERE owner=?').get(owner));
    return { data: stateSchema.parse(JSON.parse(row.state)), revision: row.revision };
  }
  mutate(owner: string, revision: number, action: Action) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.read(owner);
      if (revision !== current.revision) throw new ConflictError();
      const data = applyAction(current.data, action);
      this.db.prepare('UPDATE budgets SET state=?,revision=revision+1 WHERE owner=? AND revision=?').run(JSON.stringify(data), owner, revision);
      this.db.exec('COMMIT');
      return { data, revision: revision + 1 };
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  session(owner: string): string {
    this.db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    this.db.prepare('INSERT INTO sessions(hash,owner,expires) VALUES (?,?,?)').run(this.hash(token), owner, Date.now() + 7 * 86400_000);
    return token;
  }
  owner(token: string): string | null {
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const row = this.db.prepare('SELECT owner FROM sessions WHERE hash=? AND expires>?').get(this.hash(token), Date.now());
    return row && typeof row.owner === 'string' ? row.owner : null;
  }
  private hash(token: string): string { return createHash('sha256').update(token).digest('hex'); }
  close(): void { this.db.close(); }
}
