'use client';

import type { WhatsappAudience, WhatsappAudienceUpdate } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Power, X } from 'lucide-react';
import { useId, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useSnackbar } from '@/components/ui/snackbar';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';

type AudienceAction =
  | { kind: 'create'; name: string }
  | { kind: 'rename'; audienceId: string; name: string }
  | { kind: 'toggle'; audienceId: string; isActive: boolean };

function messageFor(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The audience could not be updated.';
}

export function WhatsappAudienceManager() {
  const createInputId = useId();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { audiences, refreshAudiences, selectedAudienceId } = useWhatsappAccount();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<WhatsappAudience | null>(null);

  const mutation = useMutation({
    mutationFn: (action: AudienceAction) => {
      if (action.kind === 'create') {
        return api.admin.whatsapp.audiences.create({ name: action.name });
      }

      const body: WhatsappAudienceUpdate =
        action.kind === 'rename'
          ? { name: action.name }
          : { is_active: action.isActive };

      return api.admin.whatsapp.audiences.update(action.audienceId, body);
    },
    onSuccess: async (audience, action) => {
      await Promise.all([
        refreshAudiences(),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'audiences'] }),
      ]);

      if (action.kind === 'create') {
        setNewName('');
        success('Audience created', `“${audience.name}” is ready for contacts and templates.`);
      } else if (action.kind === 'rename') {
        setEditingId(null);
        setEditingName('');
        success('Audience renamed');
      } else {
        setDeactivateTarget(null);
        success(action.isActive ? 'Audience activated' : 'Audience deactivated');
      }
    },
  });

  const activeCount = audiences.filter((audience) => audience.is_active).length;

  function submitCreate(): void {
    const name = newName.trim();

    if (name === '') {
      return;
    }

    mutation.mutate({ kind: 'create', name });
  }

  function submitRename(audienceId: string): void {
    const name = editingName.trim();

    if (name === '') {
      return;
    }

    mutation.mutate({ kind: 'rename', audienceId, name });
  }

  const pendingAction = mutation.isPending ? mutation.variables : undefined;

  return (
    <Card>
      <CardHeader>
        <h2 className="text-base font-semibold text-ink">Audiences</h2>
        <p className="text-sm text-ink-secondary">
          Audiences separate contacts, templates, campaigns and inbox conversations inside this
          account. Deactivating an audience keeps its history but pauses its running campaigns and
          blocks new sends.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {mutation.isError ? (
          <Alert variant="error" title="Audience could not be updated">
            <p>{messageFor(mutation.error)}</p>
          </Alert>
        ) : null}

        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            submitCreate();
          }}
        >
          <FormField id={createInputId} label="New audience name" className="min-w-0 flex-1">
            <Input
              id={createInputId}
              value={newName}
              maxLength={80}
              placeholder="e.g. NEET 2026"
              onChange={(event) => setNewName(event.target.value)}
            />
          </FormField>
          <Button
            type="submit"
            className="min-h-11 shrink-0"
            loading={pendingAction?.kind === 'create'}
            disabled={mutation.isPending || newName.trim() === ''}
            leadingIcon={<Plus aria-hidden="true" className="size-4" />}
          >
            Add audience
          </Button>
        </form>

        <ul className="m-0 list-none divide-y divide-line rounded-card border border-line p-0">
          {audiences.map((audience) => {
            const editing = editingId === audience.audience_id;
            const busy =
              pendingAction !== undefined &&
              pendingAction.kind !== 'create' &&
              pendingAction.audienceId === audience.audience_id;

            return (
              <li
                key={audience.audience_id}
                className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                {editing ? (
                  <form
                    className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitRename(audience.audience_id);
                    }}
                  >
                    <label htmlFor={`audience-name-${audience.audience_id}`} className="sr-only">
                      Audience name for {audience.name}
                    </label>
                    <Input
                      id={`audience-name-${audience.audience_id}`}
                      className="min-w-0 flex-1"
                      value={editingName}
                      maxLength={80}
                      onChange={(event) => setEditingName(event.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        size="sm"
                        className="min-h-11"
                        loading={pendingAction?.kind === 'rename' && busy}
                        disabled={mutation.isPending || editingName.trim() === ''}
                        leadingIcon={<Check aria-hidden="true" className="size-3.5" />}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11"
                        disabled={mutation.isPending}
                        leadingIcon={<X aria-hidden="true" className="size-3.5" />}
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{audience.name}</span>
                      {audience.is_default ? (
                        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                          Default
                        </span>
                      ) : null}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          audience.is_active
                            ? 'bg-success-soft text-success'
                            : 'bg-subtle text-ink-secondary'
                        }`}
                      >
                        {audience.is_active ? 'Active' : 'Inactive'}
                      </span>
                      {audience.audience_id === selectedAudienceId ? (
                        <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                          Selected
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {audience.contacts_total} active{' '}
                      {audience.contacts_total === 1 ? 'contact' : 'contacts'}
                    </p>
                  </div>
                )}

                {editing ? null : (
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      aria-label={`Rename audience ${audience.name}`}
                      disabled={mutation.isPending}
                      leadingIcon={<Pencil aria-hidden="true" className="size-3.5" />}
                      onClick={() => {
                        setEditingId(audience.audience_id);
                        setEditingName(audience.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={`min-h-11 ${audience.is_active ? 'text-danger' : ''}`}
                      aria-label={`${audience.is_active ? 'Deactivate' : 'Activate'} audience ${audience.name}`}
                      loading={busy}
                      disabled={
                        mutation.isPending || (audience.is_active && activeCount <= 1)
                      }
                      leadingIcon={<Power aria-hidden="true" className="size-3.5" />}
                      onClick={() => {
                        if (audience.is_active) {
                          setDeactivateTarget(audience);
                        } else {
                          mutation.mutate({
                            kind: 'toggle',
                            audienceId: audience.audience_id,
                            isActive: true,
                          });
                        }
                      }}
                    >
                      {audience.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {activeCount <= 1 ? (
          <p className="text-xs text-ink-muted">
            At least one audience must stay active in every account.
          </p>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={deactivateTarget !== null}
        title={
          deactivateTarget === null
            ? 'Deactivate audience?'
            : `Deactivate “${deactivateTarget.name}”?`
        }
        description="Its contacts, templates, campaigns and conversations stay in history. Running campaigns in this audience are paused, and new sends are blocked until it is activated again."
        confirmLabel="Deactivate audience"
        tone="danger"
        loading={
          pendingAction?.kind === 'toggle' &&
          deactivateTarget !== null &&
          pendingAction.audienceId === deactivateTarget.audience_id
        }
        onConfirm={() => {
          if (deactivateTarget !== null) {
            mutation.mutate({
              kind: 'toggle',
              audienceId: deactivateTarget.audience_id,
              isActive: false,
            });
          }
        }}
        onCancel={() => setDeactivateTarget(null)}
      />
    </Card>
  );
}
