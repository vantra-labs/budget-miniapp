import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { z } from 'zod';

export function validateTelegram(initData: string, token: string, allowedId: string, now = Date.now()): string | null {
  if (!initData || initData.length > 16_384) return null;
  const params = new URLSearchParams(initData);
  if (new Set(params.keys()).size !== Array.from(params.keys()).length) return null;
  const hash = params.get('hash');
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) return null;
  params.delete('hash');
  const check = Array.from(params.entries()).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const calculated = createHmac('sha256', secret).update(check).digest();
  if (!timingSafeEqual(calculated, Buffer.from(hash, 'hex'))) return null;
  const authDate = Number(params.get('auth_date'));
  if (!Number.isSafeInteger(authDate) || authDate <= 0 || now / 1000 - authDate > 900 || authDate - now / 1000 > 30) return null;
  try {
    const user = z.object({ id: z.number().int().positive().safe() }).parse(JSON.parse(params.get('user') ?? 'null'));
    return String(user.id) === allowedId ? String(user.id) : null;
  } catch { return null; }
}
