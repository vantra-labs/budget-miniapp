# Бесплатное размещение бюджета

Согласовано: Supabase Free и публичный GitHub Pages, без платных дополнений.

- Supabase project: `kipwqigxgzrrjykhldsa`, `budget-in-balance`, Frankfurt.
- Frontend: https://vantra-labs.github.io/budget-miniapp/
- API: https://kipwqigxgzrrjykhldsa.supabase.co/functions/v1/budget-api
- Bot: https://t.me/budget_in_balance_bot

GitHub Actions проверяет типы, ESLint, тесты и сборку перед публикацией `dist`.
`VITE_API_URL` — публичный адрес API, без ключей. Локально без этой переменной
по-прежнему работает Node + SQLite через `npm run dev`.

Схема находится в `supabase/migrations`, сервер в `supabase/functions/budget-api`.
У таблиц включён RLS без публичных политик; anon/authenticated лишены прав.
Только серверный service_role работает с данными. Edge-функция проверяет подпись,
срок Telegram initData и единственный разрешённый Telegram ID на сервере.
`verify_jwt=false` отключает только стандартный вход Supabase; собственная
проверка Telegram и случайной сессии остаётся обязательной.

Сессия хранится только в памяти интерфейса; в базе — её SHA-256 и срок 7 дней.
Она передаётся заголовком, что не зависит от сторонних cookie в Telegram Web.
CORS ограничен `https://vantra-labs.github.io`. Изменения используют атомарный
UPDATE с проверкой ревизии; конфликт возвращает 409 и обновляет интерфейс.

Секреты `BOT_TOKEN`, `ALLOWED_TELEGRAM_ID`, `APP_ORIGIN`, `TIME_ZONE` находятся
в Secrets Supabase. `.env`, `.runtime`, локальные базы и бэкапы исключены из Git.
Не публиковать SQLite, настоящие финансовые данные и ответы API с секретами.

На Free проект может приостанавливаться после недели неактивности; возобновление
в панели Supabase. JSON-копия скачивается в разделе «План». Автоматические бэкапы
платного тарифа не подключены. Публикация и реальные проверки фиксируются в GATES.

Ответ на `/start` обслуживает отдельная функция `budget-bot`, без доступа к базе.
Telegram webhook требует `BOT_WEBHOOK_SECRET` (случайные 32 байта в hex),
`ALLOWED_TELEGRAM_ID` и `APP_URL` из Secrets Supabase. Приветствие и inline-кнопка
возвращаются методом `sendMessage` в ответе webhook. Игнорируются чужие аккаунты,
группы и сообщения вне `/start`. При смене webhook обновить его секрет одновременно
в Supabase и Telegram `setWebhook`; не запускать polling параллельно.
Аватарка сохранена в `assets/bot-avatar.jpg`; Telegram подтвердил её установку.
