import { z } from 'zod';

export const moneySchema = z.number().int().min(0).max(10_000_000_000);
const positiveMoney = moneySchema.positive();
export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const dateSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/).refine(value => {
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Укажи существующую дату');
const id = z.string().uuid();
const title = z.string().trim().min(1).max(48);
export const categorySchema = z.object({ id, name: title, icon: z.string().max(20) });
export const obligationSchema = z.object({ id, title, amount: positiveMoney, categoryId: id });
export const limitSchema = z.object({ categoryId: id, amount: moneySchema });
export const planSchema = z.object({ month: monthSchema, savingsPlan: moneySchema, carryover: z.boolean(), obligations: z.array(obligationSchema).max(60), limits: z.array(limitSchema).max(60) });
export const entrySchema = z.object({
  id, kind: z.enum(['expense', 'income', 'saving', 'withdrawal']), amount: positiveMoney,
  date: dateSchema, categoryId: id.nullable(), note: z.string().trim().max(200), obligationId: id.nullable(),
});
export const stateSchema = z.object({ categories: z.array(categorySchema).max(60), plans: z.array(planSchema).max(240), entries: z.array(entrySchema).max(20_000) });
export const snapshotSchema = z.object({ revision: z.number().int().nonnegative(), data: stateSchema, today: dateSchema, development: z.boolean() });
const setupSchema = planSchema.extend({ income: positiveMoney, date: dateSchema, savings: moneySchema });
export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setup'), plan: setupSchema }),
  z.object({ type: z.literal('entry'), entry: entrySchema }),
  z.object({ type: z.literal('deleteEntry'), id }),
  z.object({ type: z.literal('category'), category: categorySchema }),
  z.object({ type: z.literal('limits'), month: monthSchema, limits: z.array(limitSchema).max(60) }),
  z.object({ type: z.literal('pay'), month: monthSchema, obligationId: id, date: dateSchema, entryId: id }),
  z.object({ type: z.literal('plan'), plan: planSchema }),
]);
export const mutationSchema = z.object({ revision: z.number().int().nonnegative(), action: actionSchema });
export type Category = z.infer<typeof categorySchema>;
export type Obligation = z.infer<typeof obligationSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type BudgetState = z.infer<typeof stateSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Period = 'month' | 'week' | 'day';

const categoryNames = [
  ['Продукты', 'food'], ['Кафе и доставка', 'coffee'], ['Транспорт', 'road'], ['Жильё и коммуналка', 'home'],
  ['Связь и интернет', 'phone'], ['Здоровье', 'health'], ['Дом и быт', 'home'], ['Одежда', 'bag'],
  ['Развлечения', 'play'], ['Подписки', 'repeat'], ['Образование', 'book'], ['Работа', 'work'],
  ['Подарки', 'gift'], ['Кредиты и долги', 'card'], ['Другое', 'other'],
];
export function emptyState(): BudgetState {
  return { categories: categoryNames.map(([name, icon], index) => ({ id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, name: name ?? 'Другое', icon: icon ?? 'other' })), plans: [], entries: [] };
}
export function parseMoney(value: string): number | null {
  const cleaned = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [rubles, decimals = ''] = cleaned.split('.');
  const kopecks = Number(rubles) * 100 + Number(decimals.padEnd(2, '0'));
  return moneySchema.safeParse(kopecks).success ? kopecks : null;
}
export function formatMoney(value: number, currency = true): string {
  return new Intl.NumberFormat('ru-RU', { style: currency ? 'currency' : 'decimal', currency: 'RUB', maximumFractionDigits: value % 100 === 0 ? 0 : 2 }).format(value / 100);
}
export function inputMoney(value: number): string { return String(value / 100).replace('.', ','); }
export function todayInZone(timeZone: string, date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type: string): string => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function daysInMonth(month: string): number { return new Date(`${month}-01T12:00:00Z`).getUTCMonth() === 11 ? 31 : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate(); }
export function monthTitle(month: string): string { return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`)); }
export function flow(entry: Entry): number { return entry.kind === 'income' || entry.kind === 'withdrawal' ? entry.amount : -entry.amount; }
export function totalSavings(state: BudgetState): number { return state.entries.reduce((sum, e) => sum + (e.kind === 'saving' ? e.amount : e.kind === 'withdrawal' ? -e.amount : 0), 0); }
export function monthStats(state: BudgetState, month: string) {
  const plan = state.plans.find(item => item.month === month);
  const entries = state.entries.filter(entry => entry.date.startsWith(month));
  const total = (kind: Entry['kind']): number => entries.filter(entry => entry.kind === kind).reduce((sum, entry) => sum + entry.amount, 0);
  const opening = plan?.carryover ? state.entries.filter(entry => entry.date.slice(0, 7) < month).reduce((sum, entry) => sum + flow(entry), 0) : 0;
  const income = total('income'), expenses = total('expense'), savings = total('saving') - total('withdrawal');
  const spending = entries.filter(entry => entry.kind === 'expense' && entry.obligationId === null);
  const spendingTotal = spending.reduce((sum, entry) => sum + entry.amount, 0);
  const unpaid = (plan?.obligations ?? []).filter(item => !entries.some(entry => entry.obligationId === item.id));
  const reserved = unpaid.reduce((sum, item) => sum + item.amount, 0);
  const obligations = reserved + entries.filter(entry => entry.kind === 'expense' && entry.obligationId !== null).reduce((sum, entry) => sum + entry.amount, 0);
  const budget = income + opening - savings - obligations;
  return { plan, entries, spending, spendingTotal, obligations, income, expenses, savings, opening, budget, remaining: budget - spendingTotal, unpaid, reserved, free: budget - spendingTotal };
}
export function periodStats(state: BudgetState, month: string, period: Period, today: string) {
  const stats = monthStats(state, month), days = daysInMonth(month);
  const reference = today.startsWith(month) ? today : `${month}-01`;
  const day = Number(reference.slice(8, 10));
  const weekday = (new Date(`${reference}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = period === 'month' ? 1 : period === 'day' ? day : Math.max(1, day - weekday);
  const end = period === 'month' ? days : period === 'day' ? day : Math.min(days, day - weekday + 6);
  // Integer allocation distributes remainder kopecks across the first days of the month.
  const base = Math.floor(stats.budget / days), remainder = stats.budget - base * days;
  const budget = base * (end - start + 1) + Math.max(0, Math.min(end, remainder) - Math.min(start - 1, remainder));
  const expenses = stats.spending.filter(entry => Number(entry.date.slice(8, 10)) >= start && Number(entry.date.slice(8, 10)) <= end).reduce((sum, entry) => sum + entry.amount, 0);
  const daysLeft = today.startsWith(month) ? days - day + 1 : days;
  return { budget, expenses, remaining: budget - expenses, start, end, daysLeft, safeDaily: Math.floor(stats.free / daysLeft) };
}
export class DomainError extends Error {}
function ensure(condition: boolean, message: string): asserts condition { if (!condition) throw new DomainError(message); }
export function applyAction(previous: BudgetState, action: Action): BudgetState {
  const state = structuredClone(previous);
  const categoryExists = (categoryId: string): boolean => state.categories.some(category => category.id === categoryId);
  const checkPlan = (plan: Plan): void => {
    ensure(plan.obligations.every(item => categoryExists(item.categoryId)), 'Категория обязательного платежа не найдена');
    ensure(plan.limits.every(item => categoryExists(item.categoryId)), 'Категория лимита не найдена');
    ensure(new Set(plan.obligations.map(item => item.id)).size === plan.obligations.length, 'Платежи не должны повторяться');
    ensure(new Set(plan.limits.map(item => item.categoryId)).size === plan.limits.length, 'Категории лимитов не должны повторяться');
    const remaining = monthStats(state, plan.month).budget;
    ensure(plan.limits.reduce((sum, item) => sum + item.amount, 0) <= Math.max(0, remaining), 'Сумма лимитов больше бюджета на расходы');
  };
  if (action.type === 'setup') {
    const input = action.plan;
    ensure(!state.plans.some(plan => plan.month === input.month), 'Этот месяц уже настроен');
    ensure(input.date.startsWith(input.month), 'Дата дохода должна быть в выбранном месяце');
    ensure(input.savings <= input.income + (input.carryover ? state.entries.filter(e => e.date.slice(0,7) < input.month).reduce((sum,e) => sum + flow(e),0) : 0), 'Накопления больше доступного дохода');
    const { income, date, savings, ...plan } = input;
    state.plans.push(plan);
    state.entries.push({ id: crypto.randomUUID(), kind: 'income', amount: income, date, categoryId: null, obligationId: null, note: 'Бюджет месяца' });
    if (savings > 0) state.entries.push({ id: crypto.randomUUID(), kind: 'saving', amount: savings, date, categoryId: null, obligationId: null, note: 'Отложено в начале месяца' });
    checkPlan(plan);
    ensure(monthStats(state, plan.month).remaining >= 0, 'Дохода не хватает на обязательные платежи и накопления');
  } else if (action.type === 'category') {
    ensure(state.categories.length < 60, 'Можно создать до 60 категорий');
    ensure(!state.categories.some(item => item.id === action.category.id || item.name.toLocaleLowerCase('ru') === action.category.name.toLocaleLowerCase('ru')), 'Такая категория уже есть');
    state.categories.push(action.category);
  } else if (action.type === 'entry') {
    const entry = action.entry, old = state.entries.find(item => item.id === entry.id);
    ensure(state.plans.some(plan => plan.month === entry.date.slice(0, 7)), 'Сначала настрой бюджет для месяца этой записи');
    ensure(entry.kind !== 'expense' || (entry.categoryId !== null && categoryExists(entry.categoryId)), 'Выбери категорию расхода');
    ensure(entry.kind === 'expense' || entry.categoryId === null, 'Категория нужна только для расхода');
    ensure(entry.obligationId === null || old?.obligationId === entry.obligationId, 'Отмечай обязательные платежи через раздел плана');
    if (old?.obligationId) ensure(entry.kind === 'expense' && entry.obligationId === old.obligationId && old.date.slice(0, 7) === entry.date.slice(0, 7), 'Нельзя менять месяц и тип обязательного платежа');
    if (old) state.entries = state.entries.map(item => item.id === entry.id ? entry : item); else state.entries.push(entry);
  } else if (action.type === 'deleteEntry') {
    ensure(state.entries.some(item => item.id === action.id), 'Запись уже удалена');
    state.entries = state.entries.filter(item => item.id !== action.id);
  } else if (action.type === 'pay') {
    const plan = state.plans.find(item => item.month === action.month), obligation = plan?.obligations.find(item => item.id === action.obligationId);
    ensure(Boolean(obligation), 'Платёж не найден');
    if (!obligation) throw new DomainError('Платёж не найден');
    ensure(action.date.startsWith(action.month), 'Дата оплаты должна быть в выбранном месяце');
    ensure(!state.entries.some(item => item.obligationId === obligation.id), 'Платёж уже отмечен оплаченным');
    ensure(!state.entries.some(item => item.id === action.entryId), 'Запись с таким ID уже есть');
    state.entries.push({ id: action.entryId, kind: 'expense', amount: obligation.amount, date: action.date, categoryId: obligation.categoryId, obligationId: obligation.id, note: obligation.title });
  } else if (action.type === 'limits') {
    const plan = state.plans.find(item => item.month === action.month);
    ensure(Boolean(plan), 'Месяц не настроен');
    if (plan) { plan.limits = action.limits; checkPlan(plan); }
  } else if (action.type === 'plan') {
    const old = state.plans.find(item => item.month === action.plan.month);
    ensure(Boolean(old), 'Месяц не настроен');
    const oldIds = new Set(old?.obligations.map(item => item.id));
    const paidIds = state.entries.filter(item => item.obligationId && oldIds.has(item.obligationId)).map(item => item.obligationId);
    ensure(paidIds.every(paidId => action.plan.obligations.some(item => item.id === paidId)), 'Нельзя убрать оплаченный платёж: сначала удали связанную запись');
    state.plans = state.plans.map(item => item.month === action.plan.month ? action.plan : item);
    checkPlan(action.plan);
  }
  ensure(totalSavings(state) >= 0, 'В накоплениях недостаточно денег');
  let runningSavings = 0;
  for (const entry of [...state.entries].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'saving' ? -1 : b.kind === 'saving' ? 1 : 0))) {
    runningSavings += entry.kind === 'saving' ? entry.amount : entry.kind === 'withdrawal' ? -entry.amount : 0;
    ensure(runningSavings >= 0, 'Нельзя вернуть накопления раньше даты их внесения');
  }
  ensure(state.entries.length <= 20_000, 'Достигнут лимит 20 000 записей. Сохрани выгрузку и обратись к разработчику');
  return stateSchema.parse(state);
}
