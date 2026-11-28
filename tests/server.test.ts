import { afterEach, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { BudgetStore, ConflictError } from '../server/store';
import { validateTelegram } from '../server/auth';
import { createApp, type Config } from '../server/app';
import { emptyState, snapshotSchema } from '../shared/model';
const token = '12345:fixture-only-not-a-real-token', userId = '123456789';
function signed(date = Math.floor(Date.now() / 1000), id = Number(userId)): string {
  const params = new URLSearchParams({ auth_date: String(date), query_id: 'test', user: JSON.stringify({ id, first_name: 'Test' }) });
  const check = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  params.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update(token).digest()).update(check).digest('hex'));
  return params.toString();
}
describe('Telegram authentication', () => {
  it('accepts a signed allowlisted user and rejects forgery, wrong user, expiry and duplicate keys', () => {
    expect(validateTelegram(signed(), token, userId)).toBe(userId);
    expect(validateTelegram(signed(), 'wrong-token', userId)).toBeNull();
    expect(validateTelegram(signed(), token, '9')).toBeNull();
    expect(validateTelegram(signed(Math.floor(Date.now()/1000)-901), token, userId)).toBeNull();
    expect(validateTelegram(signed(Math.floor(Date.now()/1000)+60), token, userId)).toBeNull();
    expect(validateTelegram(`${signed()}&auth_date=1`, token, userId)).toBeNull();
    expect(validateTelegram('hash=bad', token, userId)).toBeNull();
  });
});
describe('durable store', () => {
  it('persists after reopening, isolates owners and rejects stale updates atomically', () => {
    const directory = mkdtempSync(join(tmpdir(), 'budget-test-')), path = join(directory, 'test.sqlite');
    try {
      const store = new BudgetStore(path), current = store.read('a');
      const category = { id: crypto.randomUUID(), name: 'Тест', icon: 'other' };
      store.mutate('a', current.revision, { type: 'category', category });
      expect(() => store.mutate('a', 0, { type: 'category', category })).toThrow(ConflictError);
      expect(store.read('b').data.categories).toEqual(emptyState().categories);
      const session = store.session('a'); expect(store.owner(session)).toBe('a'); expect(store.owner('bad')).toBeNull(); store.close();
      const reopened = new BudgetStore(path); expect(reopened.read('a').data.categories.some(item => item.id === category.id)).toBe(true); expect(reopened.owner(session)).toBe('a'); reopened.close();
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
});
let activeServer: Server | undefined, activeStore: BudgetStore | undefined;
afterEach(async () => { if (activeServer) await new Promise<void>(resolve => activeServer?.close(() => resolve())); activeStore?.close(); activeServer = undefined; activeStore = undefined; });
async function start(config?: Partial<Config>): Promise<string> {
  const store = new BudgetStore(':memory:'); activeStore = store;
  const app = createApp(store, { production: false, devAuth: true, token, allowedId: userId, origin: 'http://unit.test', timeZone: 'Europe/Moscow', ...config });
  const server = app.listen(0, '127.0.0.1'); activeServer = server;
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('No port');
  return `http://127.0.0.1:${address.port}`;
}
describe('HTTP authorization and data boundaries', () => {
  it('requires authentication and same-origin mutations, returns typed snapshots and blocks stale writes', async () => {
    const base = await start(); expect((await fetch(`${base}/api/state`)).status).toBe(401);
    const post = (path: string, body: unknown, cookie = '', origin = 'http://unit.test'): Promise<Response> => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', origin, cookie }, body: JSON.stringify(body) });
    expect((await post('/api/session', { initData: '' }, '', 'http://evil.test')).status).toBe(403);
    const session = await post('/api/session', { initData: '' }); expect(session.status).toBe(200);
    const cookie = session.headers.get('set-cookie')?.split(';')[0] ?? ''; expect(cookie).toContain('budget_session=');
    const response = await fetch(`${base}/api/state`, { headers: { cookie } }); const snapshot = snapshotSchema.parse(await response.json()); expect(snapshot.data.plans).toHaveLength(0);
    const action = { type: 'category', category: { id: crypto.randomUUID(), name: 'Подарки другу', icon: 'gift' } };
    expect((await post('/api/mutate', { revision: 0, action }, cookie)).status).toBe(200);
    expect((await post('/api/mutate', { revision: 0, action }, cookie)).status).toBe(409);
    expect((await post('/api/mutate', { revision: 1, action: { type: 'deleteEntry', id: 'invalid' } }, cookie)).status).toBe(422);
    const backup = await fetch(`${base}/api/export`, { headers: { cookie } }); expect(backup.headers.get('content-disposition')).toContain('attachment'); expect(backup.status).toBe(200);
  });
  it('never enables developer login in production and issues a secure cookie for valid Telegram data', async () => {
    const base = await start({ production: true, devAuth: true, origin: 'https://unit.test' });
    const login = (initData: string): Promise<Response> => fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', origin: 'https://unit.test' }, body: JSON.stringify({ initData }) });
    expect((await login('')).status).toBe(401); const valid = await login(signed()); expect(valid.status).toBe(200); expect(valid.headers.get('set-cookie')).toContain('Secure'); expect(valid.headers.get('set-cookie')).toContain('HttpOnly'); expect(valid.headers.get('set-cookie')).toContain('SameSite=None'); expect(valid.headers.get('set-cookie')).toContain('Partitioned');
  });
});
