import { z } from 'zod';
import { snapshotSchema, type Snapshot, type Action } from '../shared/model';
import { telegram } from './telegram';
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const remote = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
let session = '';
let login: Promise<void> | undefined;
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
async function request(path: string, body?: unknown): Promise<Response> {
  let response: Response;
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (remote && session) headers.set('X-Budget-Session', session);
  try { response = await fetch(remote ? `${remote}${path.replace(/^\/api/, '')}` : path, { method: body === undefined ? 'GET' : 'POST', headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) }); }
  catch { throw new ApiError('Нет связи с сервером. Проверь интернет и попробуй снова', 0); }
  if (!response.ok) {
    let data: unknown; try { data = await response.json(); } catch { data = null; }
    const parsed = errorSchema.safeParse(data);
    throw new ApiError(parsed.success ? parsed.data.error.message : 'Не удалось выполнить действие', response.status);
  }
  return response;
}
async function authenticate(): Promise<void> {
  if (!login) login = (async () => {
    const response = await request('/api/session', { initData: telegram()?.initData ?? '' });
    if (remote) session = z.object({ session: z.string().regex(/^[a-f0-9]{64}$/) }).parse(await response.json()).session;
  })().finally(() => { login = undefined; });
  await login;
}
async function authorized(path: string, body?: unknown): Promise<Response> {
  try { return await request(path, body); }
  catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    await authenticate();
    return request(path, body);
  }
}
export async function loadSnapshot(): Promise<Snapshot> { return snapshotSchema.parse(await (await authorized('/api/state')).json()); }
export async function mutate(revision: number, action: Action): Promise<Snapshot> { return snapshotSchema.parse(await (await authorized('/api/mutate', { revision, action })).json()); }
export async function downloadBackup(): Promise<void> {
  const response = await authorized('/api/export');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a'); link.href = url; link.download = `budget-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
