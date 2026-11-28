import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { createHandler } from '../supabase/functions/budget-api/handler';
import { SupabaseStore } from '../supabase/functions/budget-api/store';
import { BudgetStore } from '../server/store';
import { snapshotSchema } from '../shared/model';

const token = '1234:fixture-only', owner = '123456', origin = 'https://budget.test';
function signed(id = owner): string {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: Number(id) }) });
  const check = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  params.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update(token).digest()).update(check).digest('hex'));
  return params.toString();
}
describe('Supabase edge authorization and contract', () => {
  it('rejects foreign origins, forgery and unauthorized owners; persists changes and rejects stale writes', async () => {
    const db = new BudgetStore(':memory:');
    try {
      const handler = createHandler({ read: async id => db.read(id), mutate: async (id, revision, action) => {
        // Translate the local store conflict into the hosted adapter's contract.
        const current = db.read(id);
        if (current.revision !== revision) {
          const { ConflictError } = await import('../supabase/functions/budget-api/store'); throw new ConflictError();
        }
        return db.mutate(id, revision, action);
      }, session: async id => db.session(id), owner: async session => db.owner(session) }, { token, allowedId: owner, origin, timeZone: 'Europe/Kyiv' });
      const request = (path: string, body?: unknown, session = '', requestOrigin = origin) => handler(new Request(`https://project.supabase.co/functions/v1/budget-api${path}`, {
        method: body === undefined ? 'GET' : 'POST', headers: { origin: requestOrigin, 'Content-Type': 'application/json', 'X-Budget-Session': session }, body: body === undefined ? undefined : JSON.stringify(body),
      }));
      expect((await request('/state')).status).toBe(401);
      expect((await handler(new Request('https://project.supabase.co/budget-api/health', { headers: { origin } }))).status).toBe(200);
      expect((await request('/session', { initData: signed() }, '', 'https://evil.test')).status).toBe(403);
      expect((await request('/session', { initData: '' })).status).toBe(401);
      expect((await request('/session', { initData: signed('999') })).status).toBe(401);
      const login = await request('/session', { initData: signed() });
      const result: unknown = await login.json();
      if (typeof result !== 'object' || !result || !('session' in result) || typeof result.session !== 'string') throw new Error('Missing session');
      const session = result.session;
      const action = { type: 'category', category: { id: crypto.randomUUID(), name: 'Подарки друзьям', icon: 'gift' } };
      expect((await request('/mutate', { revision: 0, action }, session)).status).toBe(200);
      expect((await request('/mutate', { revision: 0, action }, session)).status).toBe(409);
      const snapshot = snapshotSchema.parse(await (await request('/state', undefined, session)).json());
      expect(snapshot.revision).toBe(1);
      expect(snapshot.data.categories.some(category => category.id === action.category.id)).toBe(true);
      expect((await request('/export', undefined, session)).headers.get('content-disposition')).toContain('attachment');
      expect((await request('/mutate', { revision: 1, action: {} }, session)).status).toBe(422);
    } finally { db.close(); }
  });
  it('uses conditional PostgreSQL updates and detects a concurrent winner', async () => {
    const { emptyState } = await import('../shared/model');
    const calls: Request[] = [];
    const transport: typeof fetch = async (input, init) => {
      const request = new Request(input, init); calls.push(request);
      return Response.json(request.method === 'PATCH' ? [] : [{ data: emptyState(), revision: 0 }]);
    };
    const store = new SupabaseStore('https://project.supabase.co', 'fixture-server-key', transport);
    await expect(store.mutate(owner, 0, { type: 'category', category: { id: crypto.randomUUID(), name: 'Тест', icon: 'other' } })).rejects.toThrow();
    expect(calls[1]?.url).toContain('revision=eq.0');
    expect(calls[1]?.method).toBe('PATCH');
  });
});
