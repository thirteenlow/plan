import React, { useState } from 'react';
import { View } from 'react-native';
import { BalanceEntryCard, draftFor, readDraft, type BalanceDraft } from '@/components/BalanceEntry';
import { Txt } from '@/components/ui';
import { useBalances } from '@/hooks/useBudget';
import { useActiveBudget } from '@/store/store';
import type { Account, Milli } from '@/store/types';
import { ACCOUNT_TYPE_INFO } from '@/utils/icons';

const SECTIONS: { title: string; of: (a: Account) => boolean }[] = [
  { title: 'Cash', of: (a) => ACCOUNT_TYPE_INFO[a.type].onBudget && !ACCOUNT_TYPE_INFO[a.type].credit },
  { title: 'Credit cards', of: (a) => ACCOUNT_TYPE_INFO[a.type].credit },
  { title: 'Tracking', of: (a) => !ACCOUNT_TYPE_INFO[a.type].onBudget },
];

export interface BalanceRow {
  account: Account;
  /** What Plan has now */
  current: Milli;
  /** What was entered (null while it can't be read) */
  balance: Milli | null;
  limit?: Milli;
}

/** Every open account with a balance to type in, starting from what Plan has now (Fix balances and Fresh start). */
export function useBalanceList() {
  const data = useActiveBudget();
  const balances = useBalances();
  const accounts = data.accounts.filter((a) => !a.closed).sort((a, b) => a.sort - b.sort);
  const [drafts, setDrafts] = useState<Record<string, BalanceDraft>>(() => Object.fromEntries(accounts.map((a) => [a.id, draftFor(a, balances[a.id]?.working ?? 0)])));
  const rows: BalanceRow[] = accounts.map((account) => {
    const r = readDraft(account, drafts[account.id] ?? draftFor(account, 0));
    return { account, current: balances[account.id]?.working ?? 0, balance: r.balance, limit: r.limit };
  });
  return { accounts, drafts, setDraft: (id: string, d: BalanceDraft) => setDrafts((all) => ({ ...all, [id]: d })), rows, valid: rows.every((r) => r.balance !== null) };
}

/** The accounts, grouped (cash, cards, tracking), each with its entry card. `note` says what saving does for each. */
export function BalanceList({ list, note }: { list: ReturnType<typeof useBalanceList>; note: (row: BalanceRow) => string | undefined }) {
  return (
    <View style={{ gap: 18 }}>
      {SECTIONS.map(({ title, of }) => {
        const rows = list.rows.filter((r) => of(r.account));
        if (!rows.length) return null;
        return (
          <View key={title} style={{ gap: 10 }}>
            <Txt variant="label" tone="soft" style={{ marginLeft: 4, textTransform: 'uppercase' }}>
              {title}
            </Txt>
            {rows.map((r) => (
              <BalanceEntryCard key={r.account.id} account={r.account} current={r.current} draft={list.drafts[r.account.id]} onChange={(d) => list.setDraft(r.account.id, d)} note={note(r)} />
            ))}
          </View>
        );
      })}
    </View>
  );
}
