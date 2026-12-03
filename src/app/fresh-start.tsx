import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { BalanceList, useBalanceList, type BalanceRow } from '@/components/BalanceList';
import { Screen } from '@/components/Screen';
import { Button, Card, confirm, haptic, notify, Row, Txt } from '@/components/ui';
import { useActiveBudget, useStore } from '@/store/store';
import { useTheme } from '@/theme';
import { shortDate, today } from '@/utils/date';
import { ACCOUNT_TYPE_INFO } from '@/utils/icons';

const KEPT = ['Accounts', 'Categories and groups', 'Targets', 'Payees', 'Scheduled transactions', 'Auto-log and settings'];
const CLEARED = ['Transactions', 'Assigned amounts', 'Reports and history (they stay in the old budget)'];

/**
 * Fresh start: keeps the setup, clears the history. The old budget is kept (renamed) to look things up; the new one
 * starts today with the balances entered here (cards by limit and available credit, or amount owed).
 */
export default function FreshStartScreen() {
  const data = useActiveBudget();
  const synced = useStore((s) => !!s.sync[data.id]);
  const { colors } = useTheme();
  const list = useBalanceList();
  const oldName = `${data.name} (until ${shortDate(today())})`;

  const note = (r: BalanceRow) => {
    const info = ACCOUNT_TYPE_INFO[r.account.type];
    return !info.onBudget ? 'Counts toward net worth only.' : info.credit ? 'Starts as card debt to pay off.' : 'Starts in Ready to Assign, to plan again.';
  };

  const start = async () => {
    if (!list.valid) return notify('Check the balances', 'Some amounts can’t be read yet.');
    const ok = await confirm(
      'Start fresh?',
      `“${data.name}” is kept as “${oldName}”, so nothing is lost. A new “${data.name}” starts today with these balances.`,
      'Start fresh',
    );
    if (!ok) return;
    const { updateAccount, freshStart } = useStore.getState();
    // Card limits first, so the new budget has them too.
    for (const r of list.rows) if (r.limit !== undefined && r.limit !== r.account.creditLimit) updateAccount(r.account.id, { creditLimit: r.limit });
    const id = freshStart(Object.fromEntries(list.rows.map((r) => [r.account.id, r.balance ?? 0])));
    if (!id) return notify('Couldn’t start fresh', 'Please check the balances and try again.');
    haptic('success');
    router.dismissTo('/plan');
  };

  const bullets = (items: string[], icon: 'checkmark-circle' | 'refresh-circle', color: string) =>
    items.map((t) => (
      <Row key={t} style={{ gap: 8 }}>
        <Ionicons name={icon} size={16} color={color} />
        <Txt variant="caption" style={{ flex: 1 }}>
          {t}
        </Txt>
      </Row>
    ));

  return (
    <Screen back="close" modal title="Fresh start" subtitle="Keep your setup, start your numbers over" maxWidth={640} footer={<Button title="Start fresh" disabled={!list.valid || !list.accounts.length} onPress={() => void start()} />}>
      <Card style={{ gap: 14, marginBottom: 18 }}>
        <View style={{ gap: 6 }}>
          <Txt variant="strong">Kept</Txt>
          {bullets(KEPT, 'checkmark-circle', colors.positive)}
        </View>
        <View style={{ gap: 6 }}>
          <Txt variant="strong">Starts over</Txt>
          {bullets(CLEARED, 'refresh-circle', colors.accent)}
        </View>
        <Txt variant="caption" tone="muted">
          Your current budget is kept as “{oldName}”. Switch to it any time from Budgets.
          {synced ? ' The new budget syncs to your account too; if you share this budget, invite them to the new one.' : ''}
        </Txt>
      </Card>

      <Txt variant="h3" style={{ marginBottom: 4 }}>
        Your balances today
      </Txt>
      <Txt tone="muted" style={{ marginBottom: 14 }}>
        Filled in with what Plan has now. Change any that don’t match your bank.
      </Txt>
      <BalanceList list={list} note={note} />
    </Screen>
  );
}
