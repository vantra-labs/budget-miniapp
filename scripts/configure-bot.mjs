import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

const ignored = await readFile(new URL('../.gitignore', import.meta.url), 'utf8');
if (!ignored.split(/\r?\n/).includes('.env')) throw new Error('Credential ignore rule missing');

// Reads the bot credential only from the process environment. Never logs request URLs,
// raw API errors, or Telegram responses, because their contents may include credentials.
const token = process.env.BOT_TOKEN;
if (!token || !/^\d+:[A-Za-z0-9_-]+$/.test(token)) throw new Error('Set BOT_TOKEN in the server environment first');
const metadataOnly = process.argv.includes('--metadata-only');
const expectedUsername = process.env.BOT_USERNAME;
if (!expectedUsername) throw new Error('Set BOT_USERNAME to the approved bot username');
let origin;
let appUrl;
if (!metadataOnly) {
  try { origin = new URL(process.env.APP_ORIGIN ?? ''); } catch { throw new Error('Set the deployed HTTPS APP_ORIGIN first'); }
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('APP_ORIGIN must be an HTTPS origin without a path, query, or credentials');
  appUrl = new URL(process.env.APP_URL ?? origin.origin);
  if (appUrl.origin !== origin.origin || appUrl.username || appUrl.password || appUrl.search || appUrl.hash) throw new Error('APP_URL must be on APP_ORIGIN without query or credentials');
}
async function call(method, body = {}) {
  let response;
  try { response = await globalThis.fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: globalThis.AbortSignal.timeout(20000) }); }
  catch { throw new Error(`Telegram ${method}: network request failed`); }
  let data;
  try { data = await response.json(); } catch { throw new Error(`Telegram ${method}: unreadable response`); }
  if (!response.ok || !data || data.ok !== true) throw new Error(`Telegram ${method}: request rejected (HTTP ${response.status})`);
  return data.result;
}
const bot = await call('getMe');
if (!bot || bot.is_bot !== true || bot.username !== expectedUsername) throw new Error('BOT_TOKEN does not belong to the approved BOT_USERNAME; no settings were changed');
await call('setMyName', { name: 'Мой бюджет' });
await call('setMyDescription', { description: metadataOnly
  ? 'Личный бюджет в рублях: расходы, доходы, обязательные платежи, лимиты и накопления. Мини-приложение готовится к подключению.'
  : 'Личный бюджет в рублях. Записывай расходы и доходы, планируй обязательные платежи, следи за лимитами и накоплениями. Нажми «Открыть бюджет», чтобы войти в приложение.' });
await call('setMyShortDescription', { short_description: 'Расходы, лимиты и накопления. Твой бюджет в рублях — внутри Telegram.' });
if (appUrl) {
  await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Открыть бюджет', web_app: { url: appUrl.href } } });
  const menu = await call('getChatMenuButton');
  if (menu?.type !== 'web_app' || menu.web_app?.url !== appUrl.href) throw new Error('Telegram did not confirm the expected menu URL');
}
console.info(`Bot @${expectedUsername}: ${metadataOnly ? 'profile configured; HTTPS menu pending deployment' : 'profile and HTTPS menu verified'}`);
