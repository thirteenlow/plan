import { useCloud } from '@/cloud/cloudStore';
import { useStore } from '@/store/store';
import type { BudgetData } from '@/store/types';
import { makeBudget } from '../helpers/budget';

// The account's saved personal settings, as plain JSON (encryption is beside the point here).
let mockServer: Record<string, { openedAt?: string }> | null = null;
jest.mock('@/security/crypto', () => ({
  ownDataKey: () => 'key',
  sealJSON: (_k: string, v: unknown) => JSON.stringify(v),
  openJSON: (_k: string, s: string) => JSON.parse(s),
}));
jest.mock('@/cloud/identity', () => ({ getIdentity: () => ({}) }));
jest.mock('@/cloud/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockServer ? { ciphertext: JSON.stringify(mockServer) } : null, error: null }) }) }),
      upsert: async (row: { ciphertext: string }) => {
        mockServer = JSON.parse(row.ciphertext);
        return { error: null };
      },
    }),
  }),
}));

// eslint-disable-next-line import/first
import { pullPersonal, resetPersonal } from '@/cloud/personal';

const budget = (id: string, lastOpenedAt: string): BudgetData => ({ ...makeBudget(), id, name: id, lastOpenedAt });
const meta = (remoteId: string) => ({ remoteId, role: 'owner' as const, version: 1, base: null });

beforeEach(() => {
  resetPersonal(); // a fresh app start: nothing read from the account yet
  useCloud.setState({ user: { id: 'u1', email: 'a@b.c' } });
});

describe('reopening the app', () => {
  it('stays on the budget opened on this phone, even if the account had not heard about it yet', async () => {
    // Budget 1 was last opened on the account's record; budget 2 was opened here afterwards.
    mockServer = { r1: { openedAt: '2026-11-20T10:00:00.000Z' }, r2: { openedAt: '2026-11-19T10:00:00.000Z' } };
    useStore.setState({
      budgets: { b1: budget('b1', '2026-11-20T10:00:00.000Z'), b2: budget('b2', '2026-11-21T09:00:00.000Z') },
      activeBudgetId: 'b2',
      sync: { b1: meta('r1'), b2: meta('r2') } as never,
      hydrated: true,
    });
    await pullPersonal();
    expect(useStore.getState().activeBudgetId).toBe('b2');
    // And the account now knows.
    expect(mockServer?.r2.openedAt).toBe('2026-11-21T09:00:00.000Z');
  });

  it('keeps a budget that only lives on this phone open', async () => {
    mockServer = { r1: { openedAt: '2026-11-20T10:00:00.000Z' } };
    useStore.setState({
      budgets: { b1: budget('b1', '2026-11-20T10:00:00.000Z'), local: budget('local', '2026-11-21T09:00:00.000Z') },
      activeBudgetId: 'local',
      sync: { b1: meta('r1') } as never,
      hydrated: true,
    });
    await pullPersonal();
    expect(useStore.getState().activeBudgetId).toBe('local');
  });

  it('on a new device, opens the budget used last on another device', async () => {
    mockServer = { r1: { openedAt: '2026-11-20T10:00:00.000Z' }, r2: { openedAt: '2026-11-21T10:00:00.000Z' } };
    // Both just downloaded (never opened here); the first to arrive became the open one.
    useStore.setState({ budgets: { b1: budget('b1', ''), b2: budget('b2', '') }, activeBudgetId: 'b1', sync: { b1: meta('r1'), b2: meta('r2') } as never, hydrated: true });
    await pullPersonal();
    expect(useStore.getState().activeBudgetId).toBe('b2');
  });
});
