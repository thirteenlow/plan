import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { BalanceList, useBalanceList, type BalanceRow } from '@/components/BalanceList';
import { Screen } from '@/components/Screen';
import { Button, Card, EmptyState, haptic, Row, Tap, Txt } from '@/components/ui';
import { AWAY_DAYS, lastCheckIn } from '@/engine/accounts';
import { useMonthBudget } from '@/hooks/useBudget';
import { useActiveBudget, useStore } from '@/store/store';
import { RADIUS, useTheme } from '@/theme';
import { currentMonth, daysBetween, shortDate, today } from '@/utils/date';
import { ACCOUNT_TYPE_INFO } from '@/utils/icons';
import { formatMoney } from '@/utils/money';
import { goBack } from '@/utils/nav';

/** "3 months", "5 weeks": roughly how long ago. */
function howLong(days: number) {
  if (days >= 60) return `${Math.round(days / 30)} months`;
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return `${days} days`;
}

/**
 * Fix balances: every account's real balance today in one place (cards by limit and available credit, or amount owed).
 * Each difference is added as a balance adjustment; history and the plan stay as they are. Back after a long time,
 * or with a change that would leave Ready to Assign negative, a fresh start is offered instead.
 */
export default function BalancesScreen() {
  const data = useActiveBudget();
  const { colors } = useTheme();
  const list = useBalanceList();
  const mb = useMonthBudget(currentMonth());
  const { adjustBalance, updateAccount } = useStore.getState();
  const changedBalance = (r: BalanceRow) => r.balance !== null && r.balance !== r.current;
  const changedLimit = (r: BalanceRow) => r.limit !== undefined && r.limit !== r.account.creditLimit;
  const changes = list.rows.filter((r) => changedBalance(r) || changedLimit(r));

  // Back after a while: nothing logged or approved for a month (and the budget is older than that).
  const last = lastCheckIn(data);
  const awayDays = last ? daysBetween(last, today()) : 0;
  const away = !!last && awayDays > AWAY_DAYS;
  // "Catch up here" tucks the welcome-back card away.
  const [catchUp, setCatchUp] = useState(false);

  // What saving does to the plan: cash differences move Ready to Assign; card differences are card debt.
  const diff = (r: BalanceRow) => (changedBalance(r) ? r.balance! - r.current : 0);
  const cashChange = list.rows.filter((r) => ACCOUNT_TYPE_INFO[r.account.type].onBudget && !ACCOUNT_TYPE_INFO[r.account.type].credit).reduce((s, r) => s + diff(r), 0);
  const debtChange = -list.rows.filter((r) => ACCOUNT_TYPE_INFO[r.account.type].credit).reduce((s, r) => s + diff(r), 0);
  const rtaBefore = mb.readyToAssign;
  const rtaAfter = rtaBefore + cashChange;
  const short = rtaAfter < 0 && cashChange < 0;

  const note = (r: BalanceRow) => {
    if (r.balance === null) return undefined;
    const d = r.balance - r.current;
    if (!d) return 'Matches. Nothing to change.';
    const info = ACCOUNT_TYPE_INFO[r.account.type];
    if (info.credit) return d < 0 ? `Adds ${formatMoney(-d)} of card debt.` : `Takes ${formatMoney(d)} off the card’s debt.`;
    if (!info.onBudget) return `Adjusts it by ${formatMoney(d, { sign: true })}.`;
    return d > 0 ? `Adds ${formatMoney(d)} to Ready to Assign.` : `Takes ${formatMoney(-d)} from Ready to Assign.`;
  };

  const save = () => {
    for (const r of changes) {
      if (changedLimit(r)) updateAccount(r.account.id, { creditLimit: r.limit });
      if (changedBalance(r)) adjustBalance(r.account.id, r.balance!);
    }
    haptic('success');
    // Short of money now: straight to Plan, where it's fixed by taking money back from categories.
    if (short) router.dismissTo('/plan');
    else goBack();
  };
  const freshStart = () => router.replace('/fresh-start');

  const summary = changes.length > 0 && (cashChange !== 0 || debtChange !== 0) && (
    <Card style={{ gap: 6, paddingVertical: 12, marginBottom: 10 }}>
      {cashChange !== 0 && (
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt tone="muted">Ready to Assign</Txt>
          <Txt variant="strong" style={{ fontVariant: ['tabular-nums'] }}>
            {formatMoney(rtaBefore)} →{' '}
            <Txt variant="strong" tone={rtaAfter < 0 ? 'danger' : 'positive'}>
              {formatMoney(rtaAfter)}
            </Txt>
          </Txt>
        </Row>
      )}
      {debtChange !== 0 && (
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt tone="muted">Card debt</Txt>
          <Txt variant="strong" tone={debtChange > 0 ? 'danger' : 'positive'} style={{ fontVariant: ['tabular-nums'] }}>
            {formatMoney(debtChange, { sign: true })}
          </Txt>
        </Row>
      )}
      {short && (
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
          <Txt variant="caption" tone="muted">
            You’ll take {formatMoney(-rtaAfter)} back from categories in Plan.
          </Txt>
          <Tap onPress={freshStart} accessibilityRole="link" hitSlop={8}>
            <Txt variant="caption" style={{ color: colors.accent, fontWeight: '600' }}>
              Start fresh instead
            </Txt>
          </Tap>
        </Row>
      )}
    </Card>
  );

  return (
    <Screen
      back="close"
      modal
      title="Fix balances"
      subtitle="Match each account to your bank today"
      maxWidth={640}
      footer={
        <View>
          {summary}
          <Button title={!changes.length ? 'Everything matches' : `Save ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`} disabled={!changes.length || !list.valid} onPress={save} />
        </View>
      }
    >
      {away && !catchUp && (
        <Card style={{ gap: 12, marginBottom: 18, borderWidth: 1.5, borderColor: colors.accent }}>
          <Row style={{ gap: 12, alignItems: 'flex-start' }}>
            <View style={{ width: 40, height: 40, borderRadius: RADIUS.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="hand-left-outline" size={20} color={colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Txt variant="strong">Welcome back</Txt>
              <Txt variant="caption" tone="muted">
                Your last check-in was {shortDate(last!)}, about {howLong(awayDays)} ago. Catching up here adds everything since then as one adjustment per
                account, so those months won’t show what you spent.
              </Txt>
            </View>
          </Row>
          <Txt variant="caption">A fresh start keeps your setup and starts the numbers from today. Your history stays in the old budget.</Txt>
          <Row style={{ gap: 10 }}>
            <Button title="Start fresh" icon="refresh-outline" small onPress={freshStart} style={{ flex: 1 }} />
            <Button title="Catch up here" variant="soft" small onPress={() => setCatchUp(true)} style={{ flex: 1 }} />
          </Row>
        </Card>
      )}
      {list.accounts.length ? (
        <BalanceList list={list} note={note} />
      ) : (
        <EmptyState icon="wallet-outline" title="No accounts yet" message="Add an account first, then come back to fix its balance." />
      )}
    </Screen>
  );
}
