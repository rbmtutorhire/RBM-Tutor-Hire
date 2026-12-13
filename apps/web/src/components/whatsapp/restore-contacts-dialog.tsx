'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { useSnackbar } from '@/components/ui/snackbar';
import { TagPickerFields } from '@/components/whatsapp/import-tags-picker';
import { api, ApiError } from '@/lib/api-client';

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The contacts could not be restored.';
}

export function RestoreContactsDialog({
  open,
  contactIds,
  initialTags,
  onClose,
  onRestored,
}: {
  open: boolean;
  contactIds: string[];
  initialTags: string[];
  onClose: () => void;
  onRestored: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const inputRef = useRef<HTMLInputElement>(null);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => api.admin.whatsapp.contacts.restore({ contact_ids: contactIds, tags }),
    onSuccess: async (data) => {
      success(
        'Contacts restored',
        data.restored === 1
          ? '1 contact is active again.'
          : `${data.restored} contacts are active again.`,
      );
      onRestored(data.restored);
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
    if (open) {
      setTags(initialTags);
      setError(null);
      mutation.reset();
    }
  }, [open]);

  function submit(): void {
    if (mutation.isPending) {
      return;
    }

    if (tags.length === 0) {
      setError('Choose at least one tag before restoring.');
      return;
    }

    setError(null);
    mutation.mutate();
  }

  return (
    <FilterSheet
      open={open}
      title={contactIds.length === 1 ? 'Restore contact' : `Restore ${contactIds.length} contacts`}
      description={
        contactIds.length === 1
          ? 'Choose at least one tag for the restored contact. The chosen tags replace its archived tags.'
          : 'Choose at least one tag for the restored contacts. The chosen tags replace their archived tags.'
      }
      submitLabel="Restore contacts"
      resetLabel="Cancel"
      initialFocusRef={inputRef}
      onClose={onClose}
      onReset={onClose}
      onSubmit={submit}
    >
      <div className="space-y-4">
        <Alert variant="info" title="Archived contacts">
          <p>Restored contacts become active again and can receive broadcasts.</p>
        </Alert>

        <TagPickerFields value={tags} onChange={setTags} inputRef={inputRef} />

        {error === null ? null : (
          <Alert variant="error" title="Contacts were not restored">
            {error}
          </Alert>
        )}

        <p className="flex items-center gap-2 text-sm text-ink-secondary">
          <RotateCcw aria-hidden="true" className="size-4" />
          You can choose existing tags or create new ones.
        </p>
      </div>
    </FilterSheet>
  );
}
