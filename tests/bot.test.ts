import { describe, expect, it } from 'vitest';
import { createBotHandler, welcome } from '../supabase/functions/budget-bot/handler';
const secret = 'a'.repeat(64), owner = 123456, url = 'https://budget.test/app/';
const handler = createBotHandler(secret, String(owner), url);
function request(text: string, id = owner, key = secret, type = 'private') {
  return handler(new Request('https://edge.test/budget-bot', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': key }, body: JSON.stringify({ message: { text, from: { id }, chat: { id, type } } }) }));
}
describe('Telegram start webhook', () => {
  it('returns a welcome and web app button for the owner, including deep-link start', async () => {
    for (const command of ['/start', '/start hello', '/start@budget_in_balance_bot']) {
      const response = await request(command);
      expect(await response.json()).toEqual({ method: 'sendMessage', chat_id: owner, text: welcome, reply_markup: { inline_keyboard: [[{ text: 'Открыть бюджет', web_app: { url } }]] } });
    }
  });
  it('rejects forged webhooks and ignores foreign users, groups and unrelated messages', async () => {
    expect((await request('/start', owner, 'wrong')).status).toBe(403);
    for (const response of [await request('/start', 99), await request('/start', owner, secret, 'group'), await request('hello')]) {
      expect(response.status).toBe(200); expect(await response.text()).toBe('');
    }
  });
});
