'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Tags } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { useSnackbar } from '@/components/ui/snackbar';
import { ManageTagsDialog } from '@/components/whatsapp/manage-tags-dialog';
import { TagPickerFields } from '@/components/whatsapp/import-tags-picker';
import { api, ApiError } from '@/lib/api-client';

const MAX_TAGS = 40;

function normalizeTags(tags: string[]): string[] {
  return Array.from(
    new Set(
      tags
        .map((tag) => tag.trim().toLowerCase())
        .filter((tag) => tag !== ''),
    ),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The tags could not be saved.';
}

export function ContactTagsDialog({
  open,
  contactId,
  contactName,
  value,
  onClose,
}: {
  open: boolean;
  contactId: string;
  contactName: string;
  value: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const searchRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string[]>(() => normalizeTags(value));
  const [manageOpen, setManageOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(normalizeTags(value));
      setFormError(null);
      setManageOpen(false);
    }
  }, [open, value]);

  const mutation = useMutation({
    mutationFn: (tags: string[]) => api.admin.whatsapp.contacts.update(contactId, { tags }),
    onSuccess: async () => {
      success('Tags updated');
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contact', contactId] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
      ]);
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const current = normalizeTags(value).sort().join('\u0000');
  const next = normalizeTags(draft).sort().join('\u0000');
  const unchanged = current === next;

  function save(): void {
    const tags = normalizeTags(draft);

    if (tags.length > MAX_TAGS) {
      setFormError(`You can assign at most ${MAX_TAGS} tags.`);
      return;
    }

    setFormError(null);

    if (unchanged) {
      onClose();
      return;
    }

    mutation.mutate(tags);
  }

  function handleRenamed(tag: string, newTag: string): void {
    setDraft((currentTags) =>
      normalizeTags(currentTags.map((item) => (item === tag ? newTag : item))),
    );
  }

  function handleDeleted(tag: string): void {
    setDraft((currentTags) => currentTags.filter((item) => item !== tag));
  }

  return (
    <>
      <FilterSheet
        open={open && !manageOpen}
        title={`Assign tags to ${contactName}`}
        description="Choose existing tags or create a new one. Tags are saved in lower case."
        submitLabel="Save changes"
        resetLabel="Cancel"
        submitLoading={mutation.isPending}
        submitDisabled={mutation.isPending || unchanged}
        initialFocusRef={searchRef}
        onClose={onClose}
        onReset={onClose}
        onSubmit={save}
      >
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11"
              aria-haspopup="dialog"
              leadingIcon={<Tags aria-hidden="true" className="size-4" />}
              onClick={() => setManageOpen(true)}
            >
              Manage tags
            </Button>
          </div>

          {formError === null ? null : (
            <Alert variant="error" title="Tags could not be saved">
              {formError}
            </Alert>
          )}

          <TagPickerFields
            value={draft}
            onChange={(tags) => {
              setDraft(tags);
              setFormError(null);
            }}
            inputRef={searchRef}
            maxTags={MAX_TAGS}
            searchLabel="Add tags"
            placeholder="Search tags"
            selectedLabel="Currently assigned"
            suggestionsLabel="Suggestions"
          />
        </div>
      </FilterSheet>

      <ManageTagsDialog
        open={open && manageOpen}
        onClose={() => setManageOpen(false)}
        onRenamed={handleRenamed}
        onDeleted={handleDeleted}
      />
    </>
  );
}
