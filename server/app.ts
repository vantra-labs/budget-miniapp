import express, { type ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { mutationSchema, todayInZone, DomainError } from '../shared/model.js';
import { BudgetStore, ConflictError } from './store.js';
import { validateTelegram } from './auth.js';

export interface Config { production: boolean; devAuth: boolean; token: string; allowedId: string; origin: string; timeZone: string; }
export function createApp(store: BudgetStore, config: Config) {
  if (config.production && (!config.token || !/^\d+$/.test(config.allowedId) || !config.origin.startsWith('https://'))) throw new Error('Production requires BOT_TOKEN, ALLOWED_TELEGRAM_ID and HTTPS APP_ORIGIN');
  todayInZone(config.timeZone); // Fail at startup on an invalid timezone.
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors https://web.telegram.org https://*.telegram.org");
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('origin') !== config.origin) {
      res.status(403).json({ error: { code: 'ORIGIN', message: 'Запрос пришёл с другого адреса приложения' } }); return;
    }
    next();
  });
  app.use(express.json({ limit: '96kb' }));
  const logins = new Map<string, { count: number; reset: number }>();
  app.post('/api/session', (req, res) => {
    const ip = req.socket.remoteAddress ?? 'unknown', now = Date.now();
    for (const [key, value] of logins) if (value.reset < now) logins.delete(key);
    const rate = logins.get(ip) ?? { count: 0, reset: now + 900_000 };
    rate.count++; logins.set(ip, rate);
    if (rate.count > 30) { res.status(429).json({ error: { code: 'RATE', message: 'Слишком много попыток входа. Подожди 15 минут' } }); return; }
    const body = z.object({ initData: z.string().max(16384) }).safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: { code: 'INPUT', message: 'Некорректные данные входа' } }); return; }
    const local = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    const owner = !config.production && config.devAuth && local && !body.data.initData ? 'local-development' : validateTelegram(body.data.initData, config.token, config.allowedId);
    if (!owner) { res.status(401).json({ error: { code: 'AUTH', message: 'Открой приложение через своего Telegram-бота. Если оно давно открыто — закрой и открой заново' } }); return; }
    // Telegram Web embeds Mini Apps cross-site. A partitioned secure cookie supports that
    // context; mutations still require the exact application Origin above.
    res.cookie('budget_session', store.session(owner), { httpOnly: true, secure: config.production, sameSite: config.production ? 'none' : 'strict', partitioned: config.production, path: '/api', maxAge: 7 * 86400_000 });
    res.json({ ok: true });
  });
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', (req, res, next) => {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('budget_session='))?.slice('budget_session='.length) ?? '';
    const owner = store.owner(cookie);
    if (!owner) { res.status(401).json({ error: { code: 'AUTH', message: 'Нужно войти через Telegram' } }); return; }
    res.locals.owner = owner; next();
  });
  const ownerSchema = z.string().min(1);
  app.get('/api/state', (_req, res) => {
    const owner = ownerSchema.parse(res.locals.owner);
    res.json({ ...store.read(owner), today: todayInZone(config.timeZone), development: !config.production });
  });
  app.post('/api/mutate', (req, res) => {
    const input = mutationSchema.safeParse(req.body);
    if (!input.success) { res.status(422).json({ error: { code: 'INPUT', message: 'Проверь суммы, даты и названия. Суммы должны быть положительными, до 100 млн рублей' } }); return; }
    const owner = ownerSchema.parse(res.locals.owner);
    res.json({ ...store.mutate(owner, input.data.revision, input.data.action), today: todayInZone(config.timeZone), development: !config.production });
  });
  app.get('/api/export', (_req, res) => {
    const owner = ownerSchema.parse(res.locals.owner);
    res.attachment(`budget-${todayInZone(config.timeZone)}.json`).json({ version: 1, exportedAt: new Date().toISOString(), ...store.read(owner) });
  });
  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Адрес не найден' } }));
  if (existsSync(resolve('dist/index.html'))) {
    app.use(express.static(resolve('dist'), { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
  }
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ConflictError) { res.status(409).json({ error: { code: 'CONFLICT', message: 'Данные изменились в другом окне. Они обновлены — повтори действие' } }); return; }
    if (error instanceof DomainError) { res.status(422).json({ error: { code: 'BUDGET', message: error.message } }); return; }
    if (error instanceof SyntaxError || (typeof error === 'object' && error !== null && 'status' in error && error.status === 413)) { res.status(400).json({ error: { code: 'INPUT', message: 'Не удалось прочитать запрос' } }); return; }
    console.error('Budget API failure:', error instanceof Error ? error.name : 'UnknownError');
    res.status(500).json({ error: { code: 'SERVER', message: 'Не удалось сохранить данные. Попробуй ещё раз' } });
  };
  app.use(errors);
  return app;
}
