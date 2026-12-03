import React from 'react';
import { View } from 'react-native';
import { Card, IconBadge, Row, Segmented, TextField, Txt } from '@/components/ui';
import type { Account, Milli } from '@/store/types';
import { ACCOUNT_GRADIENTS, ACCOUNT_TYPE_INFO, isCreditType } from '@/utils/icons';
import { formatMoney, formatNumber, getActiveCurrency, milliToInput, parseMoney, signedInput } from '@/utils/money';
import { filterAmountTyping, LIMITS } from '@/utils/validation';

/**
 * What the user types for one account's real balance today. Cards can be entered the way banking apps show them
 * (credit limit and available credit) or as the amount owed.
 */
export interface BalanceDraft {
  /** Cards: which way it's entered */
  mode: 'available' | 'owed';
  /** Cash and tracking accounts: the balance; debts and cards in "owed" mode: the amount owed */
  amount: string;
  limit: string;
  available: string;
}

/** Starts from what Plan has now, so only the wrong numbers need changing. */
export function draftFor(account: Account, working: Milli): BalanceDraft {
  const info = ACCOUNT_TYPE_INFO[account.type];
  const owed = -working;
  if (isCreditType(account.type) && account.creditLimit) {
    return { mode: 'available', amount: milliToInput(Math.max(owed, 0)), limit: milliToInput(account.creditLimit), available: milliToInput(account.creditLimit - owed) };
  }
  // Cards and debts: what's owed. Cash and assets: the balance, minus sign kept (an overdrawn account).
  return { mode: 'owed', amount: info.debt ? milliToInput(Math.max(owed, 0)) : signedInput(working), limit: '', available: '' };
}

/** The balance a draft means (debts negative) and the card's limit, or an error to show. */
export function readDraft(account: Account, d: BalanceDraft): { balance: Milli | null; limit?: Milli; error?: string } {
  const info = ACCOUNT_TYPE_INFO[account.type];
  const num = (s: string) => (s.trim() ? parseMoney(s) : 0);
  if (isCreditType(account.type)) {
    const limit = num(d.limit);
    if (limit === null || limit < 0) return { balance: null, error: 'Check the credit limit.' };
    if (d.mode === 'available') {
      const available = num(d.available);
      if (!limit) return { balance: null, error: 'Enter the credit limit.' };
      if (available === null || available < 0) return { balance: null, error: 'Check the available credit.' };
      // Available above the limit: the card is in credit (paid more than owed).
      return { balance: available - limit, limit };
    }
    const owed = num(d.amount);
    if (owed === null) return { balance: null, error: 'Check the amount owed.' };
    return { balance: -Math.abs(owed), limit: limit || undefined };
  }
  const v = num(d.amount);
  if (v === null) return { balance: null, error: 'Check the amount.' };
  return { balance: info.debt ? -Math.abs(v) : v };
}

/**
 * One account's balance entry: cash and tracking accounts take the balance; cards take the limit and available credit
 * (or the amount owed) and show what's owed. `note` says what saving will do (an adjustment, a starting balance).
 */
export function BalanceEntryCard({ account, current, draft, onChange, note }: { account: Account; current: Milli; draft: BalanceDraft; onChange: (d: BalanceDraft) => void; note?: string }) {
  const info = ACCOUNT_TYPE_INFO[account.type];
  const credit = isCreditType(account.type);
  const read = readDraft(account, draft);
  const set = (patch: Partial<BalanceDraft>) => onChange({ ...draft, ...patch });
  const money = (label: string, value: string, onText: (t: string) => void, opts: { negative?: boolean } = {}) => (
    <TextField
      label={label}
      value={value}
      onChangeText={onText}
      filter={(t) => filterAmountTyping(t, getActiveCurrency(), { allowNegative: !!opts.negative })}
      maxLength={LIMITS.amountChars}
      keyboardType={opts.negative ? 'numbers-and-punctuation' : 'decimal-pad'}
      placeholder={formatNumber(0)}
      calculator={{ allowNegative: !!opts.negative }}
    />
  );

  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ gap: 12 }}>
        <IconBadge name={account.name} icon={info.icon} colors={ACCOUNT_GRADIENTS[account.type]} size={36} />
        <View style={{ flex: 1 }}>
          <Txt variant="strong" numberOfLines={1}>
            {account.name}
          </Txt>
          <Txt variant="caption" tone="muted">
            {info.label} · now {credit || info.debt ? `${formatMoney(Math.max(-current, 0))} owed` : formatMoney(current)}
          </Txt>
        </View>
      </Row>

      {credit ? (
        <>
          <Segmented
            value={draft.mode}
            onChange={(mode) => set({ mode })}
            options={[
              { value: 'available', label: 'Available credit' },
              { value: 'owed', label: 'Amount owed' },
            ]}
          />
          {draft.mode === 'available' ? (
            <View style={{ gap: 10 }}>
              {money('Credit limit', draft.limit, (limit) => set({ limit }))}
              {money('Available credit', draft.available, (available) => set({ available }))}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {money('Amount owed', draft.amount, (amount) => set({ amount }))}
              {money('Credit limit (optional)', draft.limit, (limit) => set({ limit }))}
            </View>
          )}
          {read.balance !== null && (
            <Txt variant="strong" tone={read.balance < 0 ? 'danger' : 'positive'}>
              {read.balance <= 0 ? `You owe ${formatMoney(-read.balance)}` : `In credit by ${formatMoney(read.balance)}`}
              {draft.mode === 'owed' && read.limit ? ` · ${formatMoney(read.limit + read.balance)} available` : ''}
            </Txt>
          )}
        </>
      ) : (
        money(info.debt ? 'Amount owed' : 'Balance today', draft.amount, (amount) => set({ amount }), { negative: !info.debt })
      )}

      {read.error ? (
        <Txt variant="caption" tone="danger">
          {read.error}
        </Txt>
      ) : note ? (
        <Txt variant="caption" tone="muted">
          {note}
        </Txt>
      ) : null}
    </Card>
  );
}
