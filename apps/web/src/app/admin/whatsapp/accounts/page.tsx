'use client';

import type { WhatsappAccount, WhatsappAccountUpdate } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  Info,
  Pencil,
  Plus,
  Power,
  PowerOff,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useSnackbar } from '@/components/ui/snackbar';
import { WhatsappAccountDialog } from '@/components/whatsapp/whatsapp-account-dialog';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, apiOrigin, ApiError, setWhatsappAccountId } from '@/lib/api-client';

type ConfirmAction = {
  type: 'default' | 'deactivate';
  account: WhatsappAccount;
};

type ActionVariables = {
  account: WhatsappAccount;
  body: WhatsappAccountUpdate;
  successMessage: string;
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={
        active
          ? 'inline-flex rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success'
          : 'inline-flex rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary'
      }
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function AccountBadges({ account, current }: { account: WhatsappAccount; current: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge active={account.is_active} />
      {account.is_default ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          Default
        </span>
      ) : null}
      {current ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-text">
          <Check aria-hidden="true" className="size-3.5" />
          Current
        </span>
      ) : null}
    </div>
  );
}

function WebhookUrlField({
  account,
  onCopy,
}: {
  account: WhatsappAccount;
  onCopy: (account: WhatsappAccount) => void;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <code className="min-w-0 flex-1 break-all rounded-control bg-subtle px-3 py-2 text-xs leading-5 text-ink-secondary">
        {apiOrigin()}
        {account.webhook_path}
      </code>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="size-11 shrink-0 p-0"
        aria-label={`Copy webhook URL for ${account.name}`}
        title="Copy webhook URL"
        onClick={() => onCopy(account)}
      >
        <Copy aria-hidden="true" className="size-3.5" />
      </Button>
    </div>
  );
}

function AccountActions({
  account,
  current,
  busy,
  idPrefix,
  onEdit,
  onSwitch,
  onSetDefault,
  onDeactivate,
  onReactivate,
}: {
  account: WhatsappAccount;
  current: boolean;
  busy: boolean;
  idPrefix: string;
  onEdit: (account: WhatsappAccount) => void;
  onSwitch: (account: WhatsappAccount) => void;
  onSetDefault: (account: WhatsappAccount) => void;
  onDeactivate: (account: WhatsappAccount) => void;
  onReactivate: (account: WhatsappAccount) => void;
}) {
  const defaultNoteId = `${idPrefix}-default-note`;
  const inactiveNoteId = `${idPrefix}-inactive-note`;

  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="col-span-2 min-h-11 sm:col-span-1"
        disabled={busy}
        leadingIcon={<Pencil aria-hidden="true" className="size-4" />}
        onClick={() => onEdit(account)}
      >
        Edit
      </Button>
      {!current ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          aria-label={`Switch to ${account.name}`}
          disabled={busy}
          leadingIcon={<ArrowRightLeft aria-hidden="true" className="size-4" />}
          onClick={() => onSwitch(account)}
        >
          Switch
        </Button>
      ) : null}
      {!account.is_default ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          aria-describedby={account.is_active ? undefined : inactiveNoteId}
          disabled={busy || !account.is_active}
          title={
            account.is_active
              ? 'Make this the default account'
              : 'Reactivate this account before making it the default.'
          }
          leadingIcon={<Star aria-hidden="true" className="size-4" />}
          onClick={() => onSetDefault(account)}
        >
          Set as default
        </Button>
      ) : null}
      {account.is_active ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`min-h-11 ${account.is_default ? '' : 'text-danger'}`}
          aria-describedby={account.is_default ? defaultNoteId : undefined}
          disabled={busy || account.is_default}
          title={
            account.is_default
              ? 'Make another active account the default before deactivating this one.'
              : 'Deactivate this account'
          }
          leadingIcon={<PowerOff aria-hidden="true" className="size-4" />}
          onClick={() => onDeactivate(account)}
        >
          Deactivate
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          loading={busy}
          disabled={busy}
          leadingIcon={<Power aria-hidden="true" className="size-4" />}
          onClick={() => onReactivate(account)}
        >
          Reactivate
        </Button>
      )}
    </div>
  );
}

export default function WhatsAppAccountsPage() {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { accounts, selectedAccountId } = useWhatsappAccount();
  const [dialogAccount, setDialogAccount] = useState<WhatsappAccount | null | undefined>(undefined);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAccountId, setPendingAccountId] = useState<string | null>(null);
  const activeAccounts = accounts.filter((account) => account.is_active).length;
  const defaultAccount = accounts.find((account) => account.is_default);

  const updateMutation = useMutation({
    mutationFn: ({ account, body }: ActionVariables) =>
      api.admin.whatsapp.accounts.update(account.account_id, body),
    onSuccess: async (_account, variables) => {
      setActionError(null);
      setConfirmAction(null);
      setPendingAccountId(null);
      success(variables.successMessage);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'accounts'] });
    },
    onError: (error) => {
      setConfirmAction(null);
      setPendingAccountId(null);
      setActionError(errorMessage(error, 'The account could not be updated. Try again.'));
    },
  });

  function openConfirm(type: ConfirmAction['type'], account: WhatsappAccount): void {
    setActionError(null);
    setConfirmAction({ type, account });
  }

  function reactivate(account: WhatsappAccount): void {
    setActionError(null);
    setPendingAccountId(account.account_id);
    updateMutation.mutate({
      account,
      body: { is_active: true },
      successMessage: `${account.name} reactivated`,
    });
  }

  function confirmUpdate(): void {
    if (confirmAction === null) {
      return;
    }

    setPendingAccountId(confirmAction.account.account_id);

    if (confirmAction.type === 'default') {
      updateMutation.mutate({
        account: confirmAction.account,
        body: { is_default: true },
        successMessage: `${confirmAction.account.name} is now the default account`,
      });
      return;
    }

    updateMutation.mutate({
      account: confirmAction.account,
      body: { is_active: false },
      successMessage: `${confirmAction.account.name} deactivated`,
    });
  }

  async function copyWebhook(account: WhatsappAccount): Promise<void> {
    const url = `${apiOrigin()}${account.webhook_path}`;

    try {
      await navigator.clipboard.writeText(url);
      setActionError(null);
      success('Webhook URL copied');
    } catch {
      setActionError(`Could not copy the webhook URL. Select and copy ${url} manually.`);
    }
  }

  function switchAccount(account: WhatsappAccount): void {
    setActionError(null);
    window.sessionStorage.setItem('rbm:whatsapp-account-id', account.account_id);
    const next = new URL(window.location.href);
    next.searchParams.set('account', account.account_id);
    next.searchParams.delete('audience');
    next.searchParams.delete('thread');
    setWhatsappAccountId(account.account_id);
    window.location.assign(`${next.pathname}${next.search}${next.hash}`);
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 gap-4">
              <span className="hidden size-12 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary sm:flex">
                <Building2 aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 max-w-2xl space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
                  WhatsApp Marketing
                </p>
                <h1 className="text-2xl font-semibold text-ink">WhatsApp accounts</h1>
                <p className="text-sm leading-6 text-ink-secondary">
                  Manage brand accounts, each with its own audiences, settings, webhook and sending
                  timezone.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                  <span>
                    <strong className="font-semibold tabular-nums text-ink">
                      {accounts.length}
                    </strong>{' '}
                    {accounts.length === 1 ? 'account' : 'accounts'}
                  </span>
                  <span>
                    <strong className="font-semibold tabular-nums text-ink">
                      {activeAccounts}
                    </strong>{' '}
                    active
                  </span>
                  {defaultAccount !== undefined ? (
                    <span>
                      Default:{' '}
                      <strong className="font-semibold text-ink">{defaultAccount.name}</strong>
                    </span>
                  ) : null}
                </div>
                <div className="flex items-start gap-2 text-sm leading-6 text-ink-muted">
                  <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <p>
                    Copy each webhook URL into Meta&apos;s WhatsApp configuration. Deactivation
                    pauses running campaigns and blocks new sends; history stays available.
                  </p>
                </div>
              </div>
            </div>
            <Button
              type="button"
              className="min-h-11 w-full shrink-0 lg:w-auto"
              leadingIcon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => setDialogAccount(null)}
            >
              New account
            </Button>
          </header>

          {actionError !== null ? (
            <Alert variant="error" title="Account action failed">
              {actionError}
            </Alert>
          ) : null}

          {accounts.length === 0 ? (
            <section className="rounded-card border border-dashed border-line-strong bg-surface p-8 text-center">
              <p className="text-base font-semibold text-ink">No accounts yet.</p>
              <p className="mt-1 text-sm text-ink-secondary">
                Create a brand account to start using WhatsApp Marketing.
              </p>
              <Button
                type="button"
                className="mt-4 min-h-11"
                leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                onClick={() => setDialogAccount(null)}
              >
                New account
              </Button>
            </section>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-card xl:block">
                <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
                  <caption className="sr-only">WhatsApp brand accounts</caption>
                  <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Account
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Timezone
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Webhook URL
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="px-4 py-3 text-right font-semibold">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {accounts.map((account) => {
                      const current = account.account_id === selectedAccountId;
                      const idPrefix = `account-row-${account.account_id}`;

                      return (
                        <tr key={account.account_id} className="align-top">
                          <td className="px-4 py-4">
                            <p className="font-semibold text-ink">{account.name}</p>
                          </td>
                          <td className="px-4 py-4 text-ink-secondary">{account.timezone}</td>
                          <td className="max-w-[360px] px-4 py-4">
                            <WebhookUrlField
                              account={account}
                              onCopy={(item) => void copyWebhook(item)}
                            />
                          </td>
                          <td className="px-4 py-4">
                            <AccountBadges account={account} current={current} />
                            {account.is_default ? (
                              <p
                                id={`${idPrefix}-default-note`}
                                className="mt-1 text-xs text-ink-muted"
                              >
                                Default accounts cannot be deactivated.
                              </p>
                            ) : null}
                            {!account.is_active ? (
                              <p
                                id={`${idPrefix}-inactive-note`}
                                className="mt-1 text-xs text-ink-muted"
                              >
                                Reactivate before making it the default.
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-4">
                            <AccountActions
                              account={account}
                              current={current}
                              busy={pendingAccountId === account.account_id}
                              idPrefix={idPrefix}
                              onEdit={(item) => setDialogAccount(item)}
                              onSwitch={switchAccount}
                              onSetDefault={(item) => openConfirm('default', item)}
                              onDeactivate={(item) => openConfirm('deactivate', item)}
                              onReactivate={reactivate}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="space-y-4 xl:hidden" aria-label="WhatsApp brand accounts">
                {accounts.map((account) => {
                  const current = account.account_id === selectedAccountId;
                  const idPrefix = `account-card-${account.account_id}`;

                  return (
                    <li
                      key={account.account_id}
                      aria-current={current ? 'true' : undefined}
                      className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
                    >
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h2 className="break-words text-base font-semibold text-ink">
                              {account.name}
                            </h2>
                            <p className="mt-1 text-sm text-ink-secondary">
                              Timezone: {account.timezone}
                            </p>
                          </div>
                          <AccountBadges account={account} current={current} />
                        </div>
                        {account.is_default ? (
                          <p id={`${idPrefix}-default-note`} className="text-xs text-ink-muted">
                            Default accounts cannot be deactivated. Make another active account the
                            default first.
                          </p>
                        ) : null}
                        {!account.is_active ? (
                          <p id={`${idPrefix}-inactive-note`} className="text-xs text-ink-muted">
                            Reactivate this account before making it the default.
                          </p>
                        ) : null}
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            Webhook URL
                          </p>
                          <div className="mt-1">
                            <WebhookUrlField
                              account={account}
                              onCopy={(item) => void copyWebhook(item)}
                            />
                          </div>
                        </div>
                        <AccountActions
                          account={account}
                          current={current}
                          busy={pendingAccountId === account.account_id}
                          idPrefix={idPrefix}
                          onEdit={(item) => setDialogAccount(item)}
                          onSwitch={switchAccount}
                          onSetDefault={(item) => openConfirm('default', item)}
                          onDeactivate={(item) => openConfirm('deactivate', item)}
                          onReactivate={reactivate}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {dialogAccount !== undefined ? (
          <WhatsappAccountDialog
            open
            account={dialogAccount}
            onClose={() => setDialogAccount(undefined)}
            onSaved={() => setDialogAccount(undefined)}
          />
        ) : null}

        <ConfirmDialog
          open={confirmAction !== null}
          title={
            confirmAction?.type === 'deactivate' ? 'Deactivate account?' : 'Set as default?'
          }
          description={
            confirmAction?.type === 'deactivate'
              ? `Deactivate ${confirmAction.account.name}?`
              : confirmAction === null
                ? undefined
                : `Make ${confirmAction.account.name} the default account?`
          }
          confirmLabel={
            confirmAction?.type === 'deactivate' ? 'Deactivate account' : 'Set as default'
          }
          tone={confirmAction?.type === 'deactivate' ? 'danger' : 'primary'}
          loading={updateMutation.isPending}
          onConfirm={confirmUpdate}
          onCancel={() => {
            if (!updateMutation.isPending) {
              setConfirmAction(null);
            }
          }}
        >
          {confirmAction?.type === 'deactivate' ? (
            <p>
              New sends and edits for this account will be blocked, and running campaigns will be
              paused with the reason operator. Contacts, templates, campaigns, inbox history and
              settings stay available. Reactivating later does not resume paused campaigns.
            </p>
          ) : (
            <p>
              Callers that omit an account will resolve to this account. The current default stops
              being the default. This account must stay active.
            </p>
          )}
        </ConfirmDialog>
      </AppShell>
    </RoleGuard>
  );
}
