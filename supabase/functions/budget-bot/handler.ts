import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { z } from 'zod';

export const welcome = 'Привет! Это «Мой бюджет» — твой личный учёт финансов в рублях.\n\nЗаписывай расходы и доходы, следи за остатком бюджета, лимитами и накоплениями.\n\nЧтобы запустить приложение, нажми «Открыть бюджет» под этим сообщением или в меню бота.';
const updateSchema = z.object({ message: z.object({
  text: z.string().optional(), from: z.object({ id: z.number().int().safe() }),
  chat: z.object({ id: z.number().int().safe(), type: z.string() }),
}).optional() });
export function createBotHandler(secret: string, owner: string, appUrl: string): (request: Request) => Promise<Response> {
  if (!/^[a-f0-9]{64}$/.test(secret) || !/^\d+$/.test(owner) || !appUrl.startsWith('https://')) throw new Error('Missing bot configuration');
  return async request => {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const provided = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
    if (!/^[a-f0-9]{64}$/.test(provided) || !timingSafeEqual(Buffer.from(provided), Buffer.from(secret))) return new Response(null, { status: 403 });
    if (Number(request.headers.get('content-length') ?? 0) > 65536) return new Response(null, { status: 413 });
    let value: unknown;
    try { const text = await request.text(); if (text.length > 65536) return new Response(null, { status: 413 }); value = JSON.parse(text); }
    catch { return new Response(null, { status: 400 }); }
    const parsed = updateSchema.safeParse(value);
    if (!parsed.success) return new Response(null, { status: 200 });
    const message = parsed.data.message;
    if (!message || message.chat.type !== 'private' || String(message.from.id) !== owner || String(message.chat.id) !== owner || !/^\/start(?:@budget_in_balance_bot)?(?:\s.*)?$/.test(message.text ?? '')) return new Response(null, { status: 200 });
    // Telegram executes a Bot API method returned as the webhook response.
    // No polling process, additional credentials or database access is needed.
    return Response.json({ method: 'sendMessage', chat_id: message.chat.id, text: welcome,
      reply_markup: { inline_keyboard: [[{ text: 'Открыть бюджет', web_app: { url: appUrl } }]] },
    });
  };
}
