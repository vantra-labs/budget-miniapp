import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { applyAction, emptyState, stateSchema, type Action } from '../../../shared/model.ts';

const rowSchema = z.object({ data: stateSchema, revision: z.number().int().nonnegative() });
export type StoredBudget = z.infer<typeof rowSchema>;
export class ConflictError extends Error {}
export class RateError extends Error {}
export interface Store {
  read(owner: string): Promise<StoredBudget>;
  mutate(owner: string, revision: number, action: Action): Promise<StoredBudget>;
  session(owner: string): Promise<string>;
  owner(token: string): Promise<string | null>;
}
export class SupabaseStore implements Store {
  constructor(private url: string, private key: string, private transport: typeof fetch = fetch) {}
  private async request(path: string, method = 'GET', body?: unknown, prefer = ''): Promise<unknown> {
    const response = await this.transport(`${this.url}/rest/v1/${path}`, {
      method, headers: { apikey: this.key, Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', Prefer: prefer },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Budget database request failed');
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  async read(owner: string): Promise<StoredBudget> {
    const path = `budget_ledger?owner=eq.${encodeURIComponent(owner)}&select=data,revision`;
    let rows = z.array(rowSchema).parse(await this.request(path));
    if (!rows.length) {
      await this.request('budget_ledger', 'POST', { owner, data: emptyState(), revision: 0 }, 'resolution=ignore-duplicates,return=minimal');
      rows = z.array(rowSchema).parse(await this.request(path));
    }
    const row = rows[0]; if (!row) throw new Error('Budget missing after initialization');
    return row;
  }
  async mutate(owner: string, revision: number, action: Action): Promise<StoredBudget> {
    const current = await this.read(owner);
    if (current.revision !== revision) throw new ConflictError();
    const data = applyAction(current.data, action);
    // PostgreSQL applies this conditional UPDATE atomically. A concurrent loser
    // gets no rows and cannot overwrite the winning revision.
    const rows = z.array(rowSchema).parse(await this.request(
      `budget_ledger?owner=eq.${encodeURIComponent(owner)}&revision=eq.${revision}&select=data,revision`,
      'PATCH', { data, revision: revision + 1 }, 'return=representation',
    ));
    const row = rows[0]; if (!row) throw new ConflictError();
    return row;
  }
  async session(owner: string): Promise<string> {
    const token = randomBytes(32).toString('hex');
    const accepted = z.boolean().parse(await this.request('rpc/budget_create_session', 'POST', { p_owner: owner, p_hash: this.hash(token) }));
    if (!accepted) throw new RateError();
    return token;
  }
  async owner(token: string): Promise<string | null> {
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const rows = z.array(z.object({ owner: z.string() })).parse(await this.request(
      `budget_sessions?hash=eq.${this.hash(token)}&expires=gt.${encodeURIComponent(new Date().toISOString())}&select=owner`,
    ));
    return rows[0]?.owner ?? null;
  }
  private hash(token: string): string { return createHash('sha256').update(token).digest('hex'); }
}
