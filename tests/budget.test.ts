import { describe, expect, it } from 'vitest';
import { applyAction, dateSchema, emptyState, monthStats, parseMoney, periodStats, totalSavings, type BudgetState, type Entry } from '../shared/model';
const uuid = (): string => crypto.randomUUID();
function setup(month = '2026-11', income = 100000): BudgetState {
  return applyAction(emptyState(), { type: 'setup', plan: { month, date: `${month}-01`, income, savings: 10000, savingsPlan: 10000, carryover: false, obligations: [{ id: uuid(), title: 'Жильё', amount: 30000, categoryId: emptyState().categories[3]?.id ?? '' }], limits: [] } });
}
function entry(state: BudgetState, kind: Entry['kind'], amount: number, date = '2026-11-20'): BudgetState { return applyAction(state, { type: 'entry', entry: { id: uuid(), kind, amount, date, categoryId: kind === 'expense' ? state.categories[0]?.id ?? null : null, note: '', obligationId: null } }); }
describe('money and dates', () => {
  it('uses exact kopecks, rejects invalid amounts and impossible dates', () => {
    expect(parseMoney('1 234,56')).toBe(123456); expect(parseMoney('0.01')).toBe(1);
    for (const input of ['-1', '1.001', 'Infinity', '1e3', 'abc', '100000001']) expect(parseMoney(input)).toBeNull();
    expect(dateSchema.safeParse('2026-02-30').success).toBe(false); expect(dateSchema.safeParse('2028-02-29').success).toBe(true);
  });
});
describe('budget ledger', () => {
  it('deducts obligations before day/week allocation and never charges payment twice', () => {
    let state = setup(); const obligation = state.plans[0]?.obligations[0]; if (!obligation) throw new Error('fixture');
    const before = periodStats(state, '2026-11', 'day', '2026-11-02');
    expect(before).toMatchObject({ budget: 2000, expenses: 0, remaining: 2000 });
    state = applyAction(state, { type: 'pay', month: '2026-11', obligationId: obligation.id, date: '2026-11-02', entryId: uuid() });
    expect(periodStats(state, '2026-11', 'day', '2026-11-02')).toEqual(before);
    expect(periodStats(state, '2026-11', 'week', '2026-11-02')).toMatchObject({ budget: 14000, expenses: 0, remaining: 14000 });
    state = entry(state, 'expense', 500, '2026-11-02');
    expect(periodStats(state, '2026-11', 'day', '2026-11-02').remaining).toBe(1500);
    expect(monthStats(state, '2026-11')).toMatchObject({ expenses: 30500, spendingTotal: 500, remaining: 59500 });
    const payment = state.entries.find(item => item.obligationId === obligation.id); if (!payment) throw new Error('fixture');
    state = applyAction(state, { type: 'entry', entry: { ...payment, amount: 31000 } });
    expect(monthStats(state, '2026-11').budget).toBe(59000);
    state = applyAction(state, { type: 'deleteEntry', id: payment.id });
    expect(monthStats(state, '2026-11')).toMatchObject({ budget: 60000, remaining: 59500, reserved: 30000 });
  });
  it('allows zero free budget but rejects obligations exceeding received income', () => {
    expect(monthStats(setup('2026-11', 40000), '2026-11').budget).toBe(0);
    expect(() => setup('2026-11', 39999)).toThrow('не хватает');
  });
  it('reserves obligations without counting them as paid and pays them once', () => {
    let state = setup(); const obligation = state.plans[0]?.obligations[0]; if (!obligation) throw new Error('fixture');
    expect(monthStats(state, '2026-11')).toMatchObject({ budget: 60000, remaining: 60000, reserved: 30000, free: 60000 });
    state = applyAction(state, { type: 'pay', month: '2026-11', obligationId: obligation.id, date: '2026-11-02', entryId: uuid() });
    expect(monthStats(state, '2026-11')).toMatchObject({ remaining: 60000, reserved: 0, free: 60000 });
    expect(() => applyAction(state, { type: 'pay', month: '2026-11', obligationId: obligation.id, date: '2026-11-02', entryId: uuid() })).toThrow('уже');
    const payment = state.entries.find(e => e.obligationId === obligation.id); if (!payment) throw new Error('fixture');
    state = applyAction(state, { type: 'deleteEntry', id: payment.id });
    expect(monthStats(state, '2026-11')).toMatchObject({ remaining: 60000, reserved: 30000 });
  });
  it('handles additional income, overspending, updates and deletion', () => {
    let state = entry(setup(), 'expense', 120000);
    expect(monthStats(state, '2026-11').remaining).toBe(-60000);
    state = entry(state, 'income', 50000); expect(monthStats(state, '2026-11').remaining).toBe(-10000);
    const expense = state.entries.find(item => item.kind === 'expense'); if (!expense) throw new Error('fixture');
    state = applyAction(state, { type: 'entry', entry: { ...expense, amount: 10000 } }); expect(monthStats(state, '2026-11').remaining).toBe(100000);
    state = applyAction(state, { type: 'deleteEntry', id: expense.id }); expect(monthStats(state, '2026-11').remaining).toBe(110000);
  });
  it('keeps accumulated savings across months and forbids negative balances', () => {
    let state = setup(); state = entry(state, 'saving', 5000);
    state = entry(state, 'withdrawal', 7000); expect(totalSavings(state)).toBe(8000);
    expect(() => entry(state, 'withdrawal', 8001)).toThrow('недостаточно');
    expect(() => entry(setup(), 'withdrawal', 100, '2026-10-01')).toThrow('Сначала настрой');
  });
  it('preserves month boundaries, leap years and exact allocation totals', () => {
    for (const month of ['2026-11', '2026-12', '2028-02']) {
      const state = setup(month, 100001); let total = 0;
      const end = month === '2028-02' ? 29 : month === '2026-12' ? 31 : 30;
      for (let day = 1; day <= end; day++) total += periodStats(state, month, 'day', `${month}-${String(day).padStart(2, '0')}`).budget;
      expect(total).toBe(monthStats(state, month).budget);
      const firstWeek = periodStats(state, month, 'week', `${month}-01`); expect(firstWeek.start).toBe(1); expect(firstWeek.end).toBeLessThanOrEqual(7);
      expect(periodStats(state, month, 'week', `${month}-${end}`).end).toBe(end);
    }
  });
  it('uses expenses from the selected day and week only', () => {
    let state = entry(setup(), 'expense', 1000, '2026-11-10'); state = entry(state, 'expense', 700, '2026-11-18');
    expect(periodStats(state, '2026-11', 'day', '2026-11-18').expenses).toBe(700);
    expect(periodStats(state, '2026-11', 'week', '2026-11-18')).toMatchObject({ start: 16, end: 22, expenses: 700 });
  });
  it('carries previous balances only when explicitly enabled and never duplicates savings', () => {
    let state = entry(setup(), 'expense', 20000);
    state = applyAction(state, { type: 'setup', plan: { month: '2026-12', date: '2026-12-01', income: 100000, savings: 0, savingsPlan: 0, carryover: true, obligations: [], limits: [] } });
    expect(monthStats(state, '2026-12')).toMatchObject({ opening: 70000, remaining: 170000 }); expect(totalSavings(state)).toBe(10000);
  });
  it('rejects duplicate categories, over-allocation and unplanned months', () => {
    const state = setup(), category = state.categories[0]; if (!category) throw new Error('fixture');
    expect(() => applyAction(state, { type: 'category', category: { ...category, id: uuid() } })).toThrow('уже');
    expect(() => applyAction(state, { type: 'limits', month: '2026-11', limits: [{ categoryId: category.id, amount: 100000 }] })).toThrow('больше бюджета');
    expect(() => entry(state, 'expense', 100, '2026-12-01')).toThrow('Сначала настрой');
  });
});
