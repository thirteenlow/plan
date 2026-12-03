import { draftFor, readDraft } from '@/components/BalanceEntry';
import { computeBudget, getMonth, categoryMonth } from '@/engine/budget';
import { accountBalances, lastCheckIn } from '@/engine/accounts';
import { useStore } from '@/store/store';
import { RTA } from '@/store/types';
import { currentMonth } from '@/utils/date';
import { $, assign, income, makeBudget, spend, THIS_MONTH } from '../helpers/budget';

function load() {
  const d = makeBudget();
  income(d, 3000);
  spend(d, 'groceries', 120);
  spend(d, 'dining', 80, `${THIS_MONTH}-06`, 'visa');
  assign(d, THIS_MONTH, 'groceries', 400);
  d.categories.find((c) => c.id === 'rent')!.target = { kind: 'needed', amount: $(1500), cadence: 'monthly', behavior: 'setAside', createdMonth: '2025-01', snoozedMonth: THIS_MONTH } as never;
  useStore.setState({ budgets: { [d.id]: d }, activeBudgetId: d.id, sync: {}, hydrated: true });
  return d;
}

describe('card balances entered like a banking app', () => {
  const card = { id: 'visa', name: 'Visa', type: 'creditCard' as const, onBudget: true, closed: false, sort: 0 };
  it('works out what is owed from the limit and available credit', () => {
    expect(readDraft(card, { mode: 'available', limit: '5000', available: '3800', amount: '' })).toEqual({ balance: -$(1200), limit: $(5000) });
    // Paid more than owed: in credit.
    expect(readDraft(card, { mode: 'available', limit: '5000', available: '5050', amount: '' }).balance).toBe($(50));
    expect(readDraft(card, { mode: 'available', limit: '', available: '3800', amount: '' }).error).toMatch(/limit/);
  });
  it('takes the amount owed directly, with the limit optional', () => {
    expect(readDraft(card, { mode: 'owed', amount: '1200', limit: '', available: '' })).toEqual({ balance: -$(1200), limit: undefined });
    expect(readDraft(card, { mode: 'owed', amount: '1200', limit: '5000', available: '' })).toEqual({ balance: -$(1200), limit: $(5000) });
  });
  it('starts from what Plan has: available credit when the limit is known', () => {
    expect(draftFor({ ...card, creditLimit: $(5000) }, -$(1200))).toMatchObject({ mode: 'available', limit: '5,000.00', available: '3,800.00' });
    expect(draftFor(card, -$(1200))).toMatchObject({ mode: 'owed', amount: '1,200.00' });
  });
});

describe('fix balances', () => {
  it('adjusts a card to the debt entered, as card debt (not spending)', () => {
    const d = load();
    useStore.getState().adjustBalance('visa', -$(1200));
    const b = useStore.getState().budgets[d.id];
    expect(accountBalances(b).visa.working).toBe(-$(1200));
    const adj = b.transactions.find((t) => t.memo === 'Balance adjusted')!;
    expect(adj).toMatchObject({ amount: -$(1120), categoryId: null, isStartingBalance: true });
  });
  it('keeps a credit limit on cards only', () => {
    const d = load();
    useStore.getState().updateAccount('visa', { creditLimit: $(5000) });
    useStore.getState().updateAccount('checking', { creditLimit: $(5000) });
    const b = useStore.getState().budgets[d.id];
    expect(b.accounts.find((a) => a.id === 'visa')!.creditLimit).toBe($(5000));
    expect(b.accounts.find((a) => a.id === 'checking')!.creditLimit).toBeUndefined();
  });
});

describe('fresh start', () => {
  it('keeps the old budget, and starts a new one with the setup and today’s balances', () => {
    const d = load();
    useStore.getState().updateAccount('visa', { creditLimit: $(5000) });
    const id = useStore.getState().freshStart({ checking: $(2500), visa: -$(1200) })!;
    const { budgets, activeBudgetId } = useStore.getState();
    expect(activeBudgetId).toBe(id);
    expect(budgets[d.id].name).toMatch(/^Test \(until /);
    expect(budgets[d.id].transactions.length).toBe(3);

    const fresh = budgets[id];
    expect(fresh.name).toBe('Test');
    expect(fresh.categories.map((c) => c.id)).toEqual(budgets[d.id].categories.map((c) => c.id));
    expect(fresh.accounts.find((a) => a.id === 'visa')!.creditLimit).toBe($(5000));
    expect(fresh.assigned).toEqual({});
    expect(fresh.transactions).toEqual([
      expect.objectContaining({ accountId: 'checking', amount: $(2500), categoryId: RTA, isStartingBalance: true }),
      expect.objectContaining({ accountId: 'visa', amount: -$(1200), categoryId: null, isStartingBalance: true }),
    ]);
    const rent = fresh.categories.find((c) => c.id === 'rent')!.target!;
    expect(rent.createdMonth).toBe(currentMonth());
    expect(rent.snoozedMonth).toBeUndefined();

    // Cash is ready to plan; the card's debt isn't overspending.
    const mb = getMonth(computeBudget(fresh, currentMonth()), currentMonth());
    expect(mb.readyToAssign).toBe($(2500));
    expect(categoryMonth(mb, 'visaPay').available).toBe(0);
    expect(mb.overspentCount).toBe(0);
    // Plan says how much more the card's bill needs.
    expect(categoryMonth(mb, 'visaPay').target).toMatchObject({ underfunded: $(1200), funded: false });
  });
  it('can set the card debt aside from the cash, so Available matches what is owed', () => {
    load();
    const id = useStore.getState().freshStart({ checking: $(2500), visa: -$(1200) }, { coverCards: true })!;
    const mb = getMonth(computeBudget(useStore.getState().budgets[id], currentMonth()), currentMonth());
    expect(mb.readyToAssign).toBe($(1300));
    expect(categoryMonth(mb, 'visaPay').available).toBe($(1200));
    expect(categoryMonth(mb, 'visaPay').target).toMatchObject({ underfunded: 0, funded: true });
  });
});

describe('card payment Available after a balance adjustment', () => {
  it('falls short of the debt until the gap is set aside', () => {
    const d = load();
    useStore.getState().adjustBalance('visa', -$(1200));
    const month = () => getMonth(computeBudget(useStore.getState().budgets[d.id], currentMonth()), currentMonth());
    const pay = categoryMonth(month(), 'visaPay');
    const gap = $(1200) - Math.max(pay.available, 0);
    expect(pay.target!.underfunded).toBe(gap);
    useStore.getState().setAssigned(currentMonth(), 'visaPay', pay.assigned + gap);
    expect(categoryMonth(month(), 'visaPay').available).toBe($(1200));
    expect(categoryMonth(month(), 'visaPay').target!.funded).toBe(true);
  });
});

describe('last check-in (for "Welcome back")', () => {
  it('is the newest transaction the user logged or approved', () => {
    const d = makeBudget();
    expect(lastCheckIn(d)).toBeNull();
    spend(d, 'groceries', 10, '2026-08-12');
    // Entered by themselves (repeating, auto-logged) and adjustments don't count.
    d.transactions.push({ id: 's1', accountId: 'checking', date: '2026-11-01', amount: -$(15), payeeId: null, categoryId: 'rent', cleared: 'uncleared', approved: false });
    d.transactions.push({ id: 'a1', accountId: 'checking', date: '2026-11-02', amount: -$(5), payeeId: null, categoryId: RTA, cleared: 'cleared', approved: true, memo: 'Balance adjusted' });
    expect(lastCheckIn(d)).toBe('2026-08-12');
  });
});
