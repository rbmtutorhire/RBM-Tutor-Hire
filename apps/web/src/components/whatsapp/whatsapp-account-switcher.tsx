'use client';

import { useId } from 'react';

import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { setWhatsappAccountId } from '@/lib/api-client';

export function WhatsappAccountSwitcher() {
  const inputId = useId();
  const { accounts, selectedAccountId } = useWhatsappAccount();
  const options = accounts.map((account) => ({
    value: account.account_id,
    label: `${account.name}${account.is_default ? ' (default)' : ''}${account.is_active ? '' : ' (inactive)'}`,
  }));

  function switchAccount(accountId: string): void {
    if (accountId === selectedAccountId) {
      return;
    }

    const account = accounts.find((item) => item.account_id === accountId);

    if (account === undefined) {
      return;
    }

    window.sessionStorage.setItem('rbm:whatsapp-account-id', account.account_id);
    const next = new URL(window.location.href);
    next.searchParams.set('account', account.account_id);
    next.searchParams.delete('audience');
    next.searchParams.delete('thread');
    setWhatsappAccountId(account.account_id);
    window.location.assign(`${next.pathname}${next.search}${next.hash}`);
  }

  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
      <Label htmlFor={inputId} className="shrink-0 text-xs font-semibold text-ink-secondary">
        Account
      </Label>
      <SearchableSelect
        id={inputId}
        className="min-w-0 sm:w-56"
        value={selectedAccountId ?? ''}
        options={options}
        onChange={switchAccount}
        placeholder="Select account"
        searchPlaceholder="Search accounts"
        emptyMessage="No matching accounts."
      />
    </div>
  );
}
