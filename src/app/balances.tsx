import React from 'react';
import { BalanceList, useBalanceList, type BalanceRow } from '@/components/BalanceList';
import { Screen } from '@/components/Screen';
import { Button, EmptyState, haptic } from '@/components/ui';
import { useStore } from '@/store/store';
import { ACCOUNT_TYPE_INFO } from '@/utils/icons';
import { formatMoney } from '@/utils/money';
import { goBack } from '@/utils/nav';

/**
 * Fix balances: every account's real balance today in one place (cards by limit and available credit, or amount owed).
 * Each difference is added as a balance adjustment; history and the plan stay as they are.
 */
export default function BalancesScreen() {
  const list = useBalanceList();
  const { adjustBalance, updateAccount } = useStore.getState();
  const changedBalance = (r: BalanceRow) => r.balance !== null && r.balance !== r.current;
  const changedLimit = (r: BalanceRow) => r.limit !== undefined && r.limit !== r.account.creditLimit;
  const changes = list.rows.filter((r) => changedBalance(r) || changedLimit(r));

  const note = (r: BalanceRow) => {
    if (r.balance === null) return undefined;
    const diff = r.balance - r.current;
    if (!diff) return 'Matches. Nothing to change.';
    const info = ACCOUNT_TYPE_INFO[r.account.type];
    if (info.credit) return diff < 0 ? `Adds ${formatMoney(-diff)} of card debt.` : `Takes ${formatMoney(diff)} off the card’s debt.`;
    return `Adds a ${formatMoney(diff, { sign: true })} adjustment${info.onBudget ? (diff > 0 ? ' to Ready to Assign' : ' from Ready to Assign') : ''}.`;
  };

  const save = () => {
    for (const r of changes) {
      if (changedLimit(r)) updateAccount(r.account.id, { creditLimit: r.limit });
      if (changedBalance(r)) adjustBalance(r.account.id, r.balance!);
    }
    haptic('success');
    goBack();
  };

  return (
    <Screen
      back="close"
      modal
      title="Fix balances"
      subtitle="Match each account to your bank today"
      maxWidth={640}
      footer={<Button title={!changes.length ? 'Everything matches' : `Save ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`} disabled={!changes.length || !list.valid} onPress={save} />}
    >
      {list.accounts.length ? (
        <BalanceList list={list} note={note} />
      ) : (
        <EmptyState icon="wallet-outline" title="No accounts yet" message="Add an account first, then come back to fix its balance." />
      )}
    </Screen>
  );
}
