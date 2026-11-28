import { createBotHandler } from './handler.ts';
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };
function required(name: string): string { const value = Deno.env.get(name); if (!value) throw new Error(`Missing ${name}`); return value; }
Deno.serve(createBotHandler(required('BOT_WEBHOOK_SECRET'), required('ALLOWED_TELEGRAM_ID'), required('APP_URL')));
