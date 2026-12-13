'use client';

import type { WhatsappContactArchive } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';

export type ArchiveTarget =
  { mode: 'selected'; contactIds: string[] } | { mode: 'tag'; tag: string; contactCount: number };

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The contacts could not be archived.';
}

export function ArchiveContactsDialog({
  target,
  onClose,
  onArchived,
}: {
  target: ArchiveTarget | null;
  onClose: () => void;
  onArchived: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const tag = target?.mode === 'tag' ? target.tag : null;
  const count =
    target === null ? 0 : target.mode === 'tag' ? target.contactCount : target.contactIds.length;
  const expected = tag ?? String(count);

  const mutation = useMutation({
    mutationFn: (body: WhatsappContactArchive) => api.admin.whatsapp.contacts.archive(body),
    onSuccess: async (data) => {
      success(
        'Contacts archived',
        data.archived === 1
          ? '1 contact was hidden from Contacts and broadcasts.'
          : `${data.archived} contacts were hidden from Contacts and broadcasts.`,
      );
      onArchived(data.archived);
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contact'] }),
        queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
      ]);
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  useEffect(() => {
    if (target !== null) {
      setConfirmation('');
      setError(null);
      mutation.reset();
    }
  }, [target]);

  if (target === null) {
    return null;
  }

  function submit(): void {
    if (target === null || mutation.isPending) {
      return;
    }

    const value = tag === null ? confirmation.trim() : confirmation.trim().toLowerCase();

    if (value !== expected) {
      setError(`Type "${expected}" exactly to confirm.`);
      return;
    }

    setError(null);
    mutation.mutate(
      target.mode === 'tag'
        ? { mode: 'tag', tag: target.tag, confirm_tag: target.tag }
        : {
            mode: 'selected',
            contact_ids: target.contactIds,
            confirm_count: target.contactIds.length,
          },
    );
  }

  return (
    <FilterSheet
      open
      title={tag === null ? `Archive ${count} contacts` : `Archive contacts tagged "${tag}"`}
      description={
        tag === null
          ? 'Archived contacts are hidden from Contacts, tags and broadcasts. Their messages and campaign history are kept.'
          : `All ${count} active contacts with this tag will be hidden from Contacts, tags and broadcasts. Their messages and campaign history is kept.`
      }
      submitLabel="Archive contacts"
      submitVariant="danger"
      resetLabel="Cancel"
      initialFocusRef={inputRef}
      onClose={onClose}
      onReset={onClose}
      onSubmit={submit}
    >
      <div className="space-y-4">
        <Alert variant="warning" title="Contacts will be hidden">
          <p>
            You can restore archived contacts from the Contacts screen. They will not receive any
            broadcasts while archived.
          </p>
        </Alert>

        <div className="space-y-1.5">
          <Label htmlFor={inputId}>Type &quot;{expected}&quot; to confirm</Label>
          <Input
            ref={inputRef}
            id={inputId}
            value={confirmation}
            autoComplete="off"
            inputMode={tag === null ? 'numeric' : 'text'}
            aria-invalid={error === null ? undefined : true}
            onChange={(event) => {
              setConfirmation(event.target.value);
              setError(null);
            }}
          />
          <p className="text-xs text-ink-muted">
            {tag === null
              ? `Type the number ${count} to confirm.`
              : `Type the tag name "${tag}" to confirm.`}
          </p>
        </div>

        {error === null ? null : (
          <Alert variant="error" title="Contacts were not archived">
            {error}
          </Alert>
        )}

        <p className="flex items-center gap-2 text-sm text-ink-secondary">
          <Archive aria-hidden="true" className="size-4" />
          Archive is reversible and does not delete campaign history.
        </p>
      </div>
    </FilterSheet>
  );
}
