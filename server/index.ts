import { createApp } from './app.js';
import { BudgetStore } from './store.js';
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const store = new BudgetStore(process.env.DATABASE_PATH ?? './data/budget.sqlite');
const app = createApp(store, { production, devAuth: process.env.DEV_AUTH === '1', token: process.env.BOT_TOKEN ?? '', allowedId: process.env.ALLOWED_TELEGRAM_ID ?? '', origin: process.env.APP_ORIGIN ?? 'http://127.0.0.1:5173', timeZone: process.env.TIME_ZONE ?? 'Europe/Kyiv' });
const server = app.listen(port, process.env.HOST ?? '127.0.0.1', () => console.info(`Budget server listening on port ${port}${production ? '' : ' (development)'}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { store.close(); process.exit(0); }));

