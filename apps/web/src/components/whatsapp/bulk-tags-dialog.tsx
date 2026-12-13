'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Tags } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { useSnackbar } from '@/components/ui/snackbar';
import { TagPickerFields } from '@/components/whatsapp/import-tags-picker';
import { api, ApiError } from '@/lib/api-client';

const MAX_TAGS = 40;

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The tags could not be updated.';
}

export function BulkTagsDialog({
  open,
  contactIds,
  onClose,
  onDone,
}: {
  open: boolean;
  contactIds: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [addTags, setAddTags] = useState<string[]>([]);
  const [removeTags, setRemoveTags] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAddTags([]);
      setRemoveTags([]);
      setFormError(null);
    }
  }, [open]);

  const mutation = useMutation({
    mutationFn: () =>
      api.admin.whatsapp.contacts.bulkTags({
        contact_ids: contactIds,
        add_tags: addTags.length > 0 ? addTags : undefined,
        remove_tags: removeTags.length > 0 ? removeTags : undefined,
      }),
    onSuccess: async (data) => {
      success(
        'Tags updated',
        `${data.updated} ${data.updated === 1 ? 'contact' : 'contacts'} changed${
          data.skipped > 0 ? `, ${data.skipped} unchanged` : ''
        }.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
      ]);
      onDone();
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const empty = addTags.length === 0 && removeTags.length === 0;

  function submit(): void {
    if (empty) {
      setFormError('Add or remove at least one tag.');
      return;
    }

    setFormError(null);
    mutation.mutate();
  }

  return (
    <FilterSheet
      open={open}
      title={`Edit tags for ${contactIds.length} ${
        contactIds.length === 1 ? 'contact' : 'contacts'
      }`}
      description="Add tags to every selected contact, remove tags from them, or do both. Archived contacts are skipped."
      submitLabel="Save changes"
      resetLabel="Cancel"
      submitLoading={mutation.isPending}
      submitDisabled={mutation.isPending || empty}
      onClose={onClose}
      onReset={onClose}
      onSubmit={submit}
    >
      <div className="space-y-5">
        {formError === null ? null : (
          <Alert variant="error" title="Tags could not be updated">
            {formError}
          </Alert>
        )}

        <div className="space-y-2 rounded-control border border-line bg-canvas p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Tags aria-hidden="true" className="size-4" />
            Add these tags
          </p>
          <TagPickerFields
            value={addTags}
            onChange={(tags) => {
              setAddTags(tags);
              setFormError(null);
            }}
            maxTags={MAX_TAGS}
            searchLabel="Add tags"
            placeholder="Search or create a tag"
            selectedLabel="Tags to add"
            suggestionsLabel="Suggestions"
          />
        </div>

        <div className="space-y-2 rounded-control border border-line bg-canvas p-3">
          <p className="text-sm font-semibold text-ink">Remove these tags</p>
          <TagPickerFields
            value={removeTags}
            onChange={(tags) => {
              setRemoveTags(tags);
              setFormError(null);
            }}
            maxTags={MAX_TAGS}
            searchLabel="Remove tags"
            placeholder="Search a tag to remove"
            selectedLabel="Tags to remove"
            suggestionsLabel="Suggestions"
          />
        </div>
      </div>
    </FilterSheet>
  );
}
