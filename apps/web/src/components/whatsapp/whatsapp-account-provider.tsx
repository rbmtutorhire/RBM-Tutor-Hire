'use client';

import type { WhatsappAccount, WhatsappAudience } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api, setWhatsappAccountId, setWhatsappAudienceId } from '@/lib/api-client';

const storageKey = 'rbm:whatsapp-account-id';
const audienceStoragePrefix = 'rbm:whatsapp-audience-id';
const accountsPath = '/admin/whatsapp/accounts';

interface WhatsappAccountContextValue {
  accounts: WhatsappAccount[];
  selectedAccountId: string | null;
  selectedAccount: WhatsappAccount | null;
  refreshAccounts: () => Promise<unknown>;
  audiences: WhatsappAudience[];
  selectedAudienceId: string | null;
  selectedAudience: WhatsappAudience | null;
  refreshAudiences: () => Promise<unknown>;
}

const WhatsappAccountContext = createContext<WhatsappAccountContextValue | null>(null);

function AccountsLoadingState({ label = 'Loading WhatsApp accounts' }: { label?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label={label}
      className="mx-auto max-w-[1440px] space-y-4 px-5 py-10"
    >
      <div className="h-8 w-56 animate-pulse rounded bg-subtle" />
      <div className="h-20 animate-pulse rounded-card bg-subtle" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-44 animate-pulse rounded-card bg-subtle" />
        <div className="h-44 animate-pulse rounded-card bg-subtle" />
      </div>
    </div>
  );
}

function chooseAccount(
  accounts: WhatsappAccount[],
  requestedId: string | null,
  storedId: string | null,
): WhatsappAccount | null {
  return (
    accounts.find((account) => account.account_id === requestedId) ??
    accounts.find((account) => account.account_id === storedId) ??
    accounts.find((account) => account.is_default && account.is_active) ??
    accounts.find((account) => account.is_default) ??
    accounts.find((account) => account.is_active) ??
    accounts[0] ??
    null
  );
}

function chooseAudience(
  audiences: WhatsappAudience[],
  requestedId: string | null,
  storedId: string | null,
): WhatsappAudience | null {
  return (
    audiences.find((audience) => audience.audience_id === requestedId) ??
    audiences.find((audience) => audience.audience_id === storedId) ??
    audiences.find((audience) => audience.is_default && audience.is_active) ??
    audiences.find((audience) => audience.is_default) ??
    audiences.find((audience) => audience.is_active) ??
    audiences[0] ??
    null
  );
}

export function WhatsappAccountProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isAdmin = status === 'authenticated' && user?.role === 'admin';
  const canUseWhatsapp = isAdmin && adminHasPermission(user.admin, 'whatsapp_marketing');
  const accountsQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'accounts'],
    queryFn: api.admin.whatsapp.accounts.list,
    enabled: canUseWhatsapp,
  });
  const accounts = accountsQuery.data?.accounts ?? [];
  const requestedId = searchParams.get('account');
  const storedId =
    typeof window === 'undefined' ? null : window.sessionStorage.getItem(storageKey);
  const selectedAccount =
    accounts.length === 0 ? null : chooseAccount(accounts, requestedId, storedId);
  const selectedAccountId = selectedAccount?.account_id ?? null;
  const audiencesQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'audiences', selectedAccountId],
    queryFn: api.admin.whatsapp.audiences.list,
    enabled: canUseWhatsapp && selectedAccountId !== null,
  });
  const audiences = audiencesQuery.data?.audiences ?? [];
  const requestedAudienceId = searchParams.get('audience');
  const storedAudienceId =
    typeof window === 'undefined' || selectedAccountId === null
      ? null
      : window.sessionStorage.getItem(`${audienceStoragePrefix}:${selectedAccountId}`);
  const selectedAudience =
    audiences.length === 0
      ? null
      : chooseAudience(audiences, requestedAudienceId, storedAudienceId);
  const selectedAudienceId = selectedAudience?.audience_id ?? null;

  if (typeof window !== 'undefined') {
    setWhatsappAccountId(canUseWhatsapp ? selectedAccountId : null);
    setWhatsappAudienceId(canUseWhatsapp ? selectedAudienceId : null);
  }

  const refreshAccounts = useCallback(() => accountsQuery.refetch(), [accountsQuery]);
  const refreshAudiences = useCallback(() => audiencesQuery.refetch(), [audiencesQuery]);

  useEffect(() => {
    if (!canUseWhatsapp || selectedAccount === null) {
      return;
    }

    window.sessionStorage.setItem(storageKey, selectedAccount.account_id);

    if (selectedAudience === null) {
      return;
    }

    window.sessionStorage.setItem(
      `${audienceStoragePrefix}:${selectedAccount.account_id}`,
      selectedAudience.audience_id,
    );

    const nextParams = new URLSearchParams(searchParams.toString());
    let changed = false;

    if (requestedId !== selectedAccount.account_id) {
      nextParams.set('account', selectedAccount.account_id);
      changed = true;
    }

    if (requestedAudienceId !== selectedAudience.audience_id) {
      nextParams.set('audience', selectedAudience.audience_id);
      changed = true;
    }

    if (changed) {
      router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
    }
  }, [
    canUseWhatsapp,
    pathname,
    requestedAudienceId,
    requestedId,
    router,
    searchParams,
    selectedAccount,
    selectedAudience,
  ]);

  const value = useMemo<WhatsappAccountContextValue>(
    () => ({
      accounts,
      selectedAccountId,
      selectedAccount,
      refreshAccounts,
      audiences,
      selectedAudienceId,
      selectedAudience,
      refreshAudiences,
    }),
    [
      accounts,
      audiences,
      refreshAccounts,
      refreshAudiences,
      selectedAccount,
      selectedAccountId,
      selectedAudience,
      selectedAudienceId,
    ],
  );

  if (status === 'loading') {
    return <AccountsLoadingState />;
  }

  if (!canUseWhatsapp) {
    return (
      <WhatsappAccountContext.Provider value={value}>{children}</WhatsappAccountContext.Provider>
    );
  }

  if (accountsQuery.isPending) {
    return <AccountsLoadingState />;
  }

  if (accountsQuery.isError) {
    return (
      <div className="mx-auto max-w-[720px] px-5 py-10">
        <Alert variant="error" title="WhatsApp accounts could not be loaded">
          <p>
            Check your connection and try again. Brand data stays unavailable until an account is
            selected.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => void accountsQuery.refetch()}
          >
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  if (accounts.length === 0 && pathname !== accountsPath) {
    return (
      <div className="mx-auto max-w-[720px] px-5 py-10">
        <Alert variant="warning" title="No WhatsApp account is configured">
          <p>Create a brand account to start using WhatsApp Marketing.</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => router.replace(accountsPath)}
          >
            Open accounts
          </Button>
        </Alert>
      </div>
    );
  }

  if (selectedAccountId !== null && audiencesQuery.isPending) {
    return <AccountsLoadingState label="Loading WhatsApp audiences" />;
  }

  if (selectedAccountId !== null && audiencesQuery.isError) {
    return (
      <div className="mx-auto max-w-[720px] px-5 py-10">
        <Alert variant="error" title="WhatsApp audiences could not be loaded">
          <p>Check your connection and try again. Audience data stays unavailable until loaded.</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => void audiencesQuery.refetch()}
          >
            Retry
          </Button>
        </Alert>
      </div>
    );
  }

  if (selectedAccountId !== null && audiences.length === 0) {
    return (
      <div className="mx-auto max-w-[720px] px-5 py-10">
        <Alert variant="warning" title="No WhatsApp audience is available">
          <p>Create an audience in Settings to continue using contacts, templates and campaigns.</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => router.replace('/admin/whatsapp/settings')}
          >
            Open settings
          </Button>
        </Alert>
      </div>
    );
  }

  return (
    <WhatsappAccountContext.Provider value={value}>
      <Fragment key={`${selectedAccountId ?? 'no-account'}:${selectedAudienceId ?? 'no-audience'}`}>
        {children}
      </Fragment>
    </WhatsappAccountContext.Provider>
  );
}

export function useWhatsappAccount(): WhatsappAccountContextValue {
  const context = useContext(WhatsappAccountContext);

  if (context === null) {
    throw new Error('useWhatsappAccount must be used inside WhatsappAccountProvider.');
  }

  return context;
}
