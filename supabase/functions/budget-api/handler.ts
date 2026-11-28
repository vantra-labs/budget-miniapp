import { z } from 'zod';
import { validateTelegram } from '../../../server/auth.ts';
import { DomainError, mutationSchema, todayInZone } from '../../../shared/model.ts';
import { ConflictError, RateError, type Store } from './store.ts';

export interface EdgeConfig { token: string; allowedId: string; origin: string; timeZone: string; }
export function createHandler(store: Store, config: EdgeConfig): (request: Request) => Promise<Response> {
  if (!config.token || !/^\d+$/.test(config.allowedId) || new URL(config.origin).origin !== config.origin || !config.origin.startsWith('https://')) throw new Error('Missing production configuration');
  todayInZone(config.timeZone);
  return async request => {
    const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
    const json = (value: unknown, status = 200): Response => new Response(JSON.stringify(value), { status, headers });
    const error = (status: number, code: string, message: string): Response => json({ error: { code, message } }, status);
    if (request.headers.get('origin') !== config.origin) return error(403, 'ORIGIN', 'Запрос пришёл с другого адреса приложения');
    headers.set('Access-Control-Allow-Origin', config.origin);
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, X-Budget-Session');
      headers.set('Access-Control-Max-Age', '600');
      return new Response(null, { status: 204, headers });
    }
    const path = new URL(request.url).pathname.replace(/^(?:\/functions\/v1)?\/budget-api/, '');
    const body = async (): Promise<unknown> => {
      if (!request.headers.get('content-type')?.startsWith('application/json')) throw new SyntaxError('Expected JSON');
      const reader = request.body?.getReader(); if (!reader) throw new SyntaxError('Empty body');
      const chunks: Uint8Array[] = []; let size = 0;
      while (true) {
        const next = await reader.read(); if (next.done) break;
        size += next.value.byteLength;
        if (size > 96 * 1024) { await reader.cancel(); throw new SyntaxError('Body too large'); }
        chunks.push(next.value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return JSON.parse(new TextDecoder().decode(bytes));
    };
    try {
      if (request.method === 'GET' && path === '/health') return json({ ok: true });
      if (request.method === 'POST' && path === '/session') {
        const input = z.object({ initData: z.string().max(16384) }).safeParse(await body());
        if (!input.success) return error(400, 'INPUT', 'Некорректные данные входа');
        const owner = validateTelegram(input.data.initData, config.token, config.allowedId);
        if (!owner) return error(401, 'AUTH', 'Открой приложение через своего Telegram-бота. Если оно давно открыто — закрой и открой заново');
        // Cross-origin Telegram WebViews may block third-party cookies. Keep this
        // opaque session in frontend memory only; never put it in a URL or storage.
        return json({ session: await store.session(owner) });
      }
      const owner = await store.owner(request.headers.get('x-budget-session') ?? '');
      if (owner !== config.allowedId) return error(401, 'AUTH', 'Нужно войти через Telegram');
      if (request.method === 'GET' && path === '/state') return json({ ...await store.read(owner), today: todayInZone(config.timeZone), development: false });
      if (request.method === 'POST' && path === '/mutate') {
        const input = mutationSchema.safeParse(await body());
        if (!input.success) return error(422, 'INPUT', 'Проверь суммы, даты и названия');
        return json({ ...await store.mutate(owner, input.data.revision, input.data.action), today: todayInZone(config.timeZone), development: false });
      }
      if (request.method === 'GET' && path === '/export') {
        headers.set('Content-Disposition', `attachment; filename="budget-${todayInZone(config.timeZone)}.json"`);
        return json({ version: 1, exportedAt: new Date().toISOString(), ...await store.read(owner) });
      }
      return error(404, 'NOT_FOUND', 'Адрес не найден');
    } catch (caught) {
      if (caught instanceof ConflictError) return error(409, 'CONFLICT', 'Данные изменились в другом окне. Они обновлены — повтори действие');
      if (caught instanceof RateError) return error(429, 'RATE', 'Слишком много попыток входа. Подожди 15 минут');
      if (caught instanceof DomainError) return error(422, 'BUDGET', caught.message);
      if (caught instanceof SyntaxError) return error(400, 'INPUT', 'Не удалось прочитать запрос');
      return error(503, 'SERVER', 'Сервер временно недоступен. Попробуй ещё раз');
    }
  };
}
