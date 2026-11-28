import { createHandler } from './handler.ts';
import { SupabaseStore } from './store.ts';

// Deno is provided by the Supabase Edge runtime; keep the reusable handler
// independent of its globals so the real request flow can be tested in Node.
declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };
function required(name: string): string {
  const value = Deno.env.get(name); if (!value) throw new Error(`Missing ${name}`);
  return value;
}
Deno.serve(createHandler(new SupabaseStore(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY')), {
  token: required('BOT_TOKEN'), allowedId: required('ALLOWED_TELEGRAM_ID'), origin: required('APP_ORIGIN'), timeZone: Deno.env.get('TIME_ZONE') ?? 'Europe/Kyiv',
}));
