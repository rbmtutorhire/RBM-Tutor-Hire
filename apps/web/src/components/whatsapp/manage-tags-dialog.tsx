'use client';

import type { WhatsappTagAction } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError } from '@/lib/api-client';

const MAX_TAG_LENGTH = 40;

function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The tag could not be updated.';
}

export function ManageTagsDialog({
  open,
  onClose,
  onRenamed,
  onDeleted,
  onArchiveTag,
}: {
  open: boolean;
  onClose: () => void;
  onRenamed?: (tag: string, newTag: string) => void;
  onDeleted?: (tag: string) => void;
  onArchiveTag?: (tag: string, contactCount: number) => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const renameInputId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [newTag, setNewTag] = useState('');
  const [editing, setEditing] = useState<{ tag: string; value: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    enabled: open,
    staleTime: 0,
  });

  const createMutation = useMutation({
    mutationFn: (tag: string) => api.admin.whatsapp.tags.create({ tag }),
    onSuccess: async (data) => {
      setNewTag('');
      setFormError(null);
      success('Tag added', `"${data.tag}" is ready to use.`);
      await queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] });
    },
    onError: (error) => setFormError(errorMessage(error)),
  });

  const mutation = useMutation({
    mutationFn: (body: WhatsappTagAction) => api.admin.whatsapp.tags.action(body),
    onSuccess: async (data) => {
      setEditing(null);
      setDeleting(null);
      setFormError(null);

      if (data.action === 'rename' && data.new_tag !== null) {
        success('Tag renamed', `${data.tag} was updated on ${data.contacts_updated} contacts.`);
        onRenamed?.(data.tag, data.new_tag);
      } else {
        success(
          'Tag deleted',
          data.contacts_updated === 0
            ? 'The unused tag was removed.'
            : `${data.tag} was removed from ${data.contacts_updated} archived contacts.`,
        );
        onDeleted?.(data.tag);
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contact'] }),
      ]);
    },
    onError: (error) => {
      setFormError(errorMessage(error));

      if (error instanceof ApiError && error.code === 'TAG_IN_USE') {
        void queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] });
      }
    },
  });

  useEffect(() => {
    if (open) {
      setSearch('');
      setNewTag('');
      setEditing(null);
      setDeleting(null);
      setFormError(null);
      createMutation.reset();
      mutation.reset();
    }
  }, [open]);

  const suggestions = tagsQuery.data?.tags ?? [];
  const normalizedSearch = normalizeTag(search);
  const filtered =
    normalizedSearch === ''
      ? suggestions
      : suggestions.filter((suggestion) => suggestion.tag.includes(normalizedSearch));

  function addTag(): void {
    const tag = normalizeTag(newTag);

    if (tag.length === 0) {
      setFormError('Enter a tag name.');
      return;
    }

    if (tag.length > MAX_TAG_LENGTH) {
      setFormError(`A tag can be at most ${MAX_TAG_LENGTH} characters.`);
      return;
    }

    if (suggestions.some((suggestion) => suggestion.tag === tag)) {
      setFormError(`Tag "${tag}" already exists.`);
      return;
    }

    setFormError(null);
    createMutation.mutate(tag);
  }

  function startEditing(tag: string): void {
    setDeleting(null);
    setFormError(null);
    setEditing({ tag, value: tag });
  }

  function saveRename(): void {
    if (editing === null) {
      return;
    }

    const newTag = normalizeTag(editing.value);

    if (newTag.length === 0) {
      setFormError('Enter a tag name.');
      return;
    }

    if (newTag.length > MAX_TAG_LENGTH) {
      setFormError(`A tag can be at most ${MAX_TAG_LENGTH} characters.`);
      return;
    }

    if (newTag === editing.tag) {
      setFormError('The new tag must be different from the current tag.');
      return;
    }

    setFormError(null);
    mutation.mutate({ action: 'rename', tag: editing.tag, new_tag: newTag });
  }

  function confirmDelete(tag: string): void {
    setEditing(null);
    setFormError(null);
    setDeleting(tag);
  }

  return (
    <FilterSheet
      open={open}
      title="Manage tags"
      description="Add, rename or delete tags. A tag can be deleted only after no active contact uses it."
      submitLabel="Done"
      resetLabel="Close"
      initialFocusRef={searchRef}
      onClose={onClose}
      onReset={onClose}
      onSubmit={onClose}
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-control border border-line bg-canvas p-3">
          <label htmlFor="manage-tag-new" className="text-sm font-semibold text-ink">
            Add a tag
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="manage-tag-new"
              value={newTag}
              maxLength={MAX_TAG_LENGTH}
              placeholder="e.g. priority"
              onChange={(event) => {
                setNewTag(event.target.value);
                setFormError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addTag();
                }

                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setNewTag('');
                  setFormError(null);
                }
              }}
            />
            <Button
              type="button"
              loading={createMutation.isPending}
              disabled={createMutation.isPending}
              leadingIcon={<Plus aria-hidden="true" className="size-4" />}
              onClick={addTag}
            >
              Add tag
            </Button>
          </div>
          <p className="text-xs text-ink-muted">
            1 to {MAX_TAG_LENGTH} characters. Tags are saved lower-case and can be used on imports
            and contacts.
          </p>
        </div>

        {formError === null ? null : (
          <Alert variant="error" title="Tag change failed">
            {formError}
          </Alert>
        )}

        <div className="relative">
          <label htmlFor="manage-tag-search" className="sr-only">
            Search tags
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
          />
          <Input
            ref={searchRef}
            id="manage-tag-search"
            className="pl-9"
            value={search}
            maxLength={MAX_TAG_LENGTH}
            placeholder="Search tags"
            onChange={(event) => {
              setSearch(event.target.value);
              setFormError(null);
            }}
          />
        </div>

        {tagsQuery.isPending ? (
          <div className="flex justify-center py-8">
            <Spinner className="size-6" />
          </div>
        ) : tagsQuery.isError ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-secondary">Tags could not be loaded.</p>
            <Button type="button" variant="outline" onClick={() => void tagsQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-ink-muted">
            {suggestions.length === 0
              ? 'No tags yet. Add one above to use it on imports and contacts.'
              : 'No matching tags.'}
          </p>
        ) : (
          <ul className="space-y-2" aria-label="Existing tags">
            {filtered.map((suggestion) => {
              const isEditing = editing?.tag === suggestion.tag;
              const isDeleting = deleting === suggestion.tag;
              const inUse = suggestion.contact_count > 0;

              return (
                <li
                  key={suggestion.tag}
                  className="rounded-control border border-line bg-surface p-3"
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <label htmlFor={renameInputId} className="text-sm font-semibold text-ink">
                        Rename &quot;{suggestion.tag}&quot;
                      </label>
                      <Input
                        id={renameInputId}
                        value={editing.value}
                        maxLength={MAX_TAG_LENGTH}
                        autoFocus
                        onChange={(event) => {
                          setEditing({ tag: suggestion.tag, value: event.target.value });
                          setFormError(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            saveRename();
                          }

                          if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            setEditing(null);
                            setFormError(null);
                          }
                        }}
                      />
                      <p className="text-xs text-ink-muted">
                        Lower-case only. If the new name already exists, both tags become one.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          loading={mutation.isPending}
                          disabled={mutation.isPending}
                          onClick={saveRename}
                        >
                          Save rename
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={mutation.isPending}
                          onClick={() => {
                            setEditing(null);
                            setFormError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : isDeleting ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-ink">
                        {inUse
                          ? `Tag "${suggestion.tag}" is in use`
                          : `Delete "${suggestion.tag}"?`}
                      </p>
                      <p className="text-sm text-ink-secondary">
                        {inUse
                          ? `Used by ${suggestion.contact_count} active ${
                              suggestion.contact_count === 1 ? 'contact' : 'contacts'
                            }. Archive those contacts first, or rename this tag to merge it.`
                          : 'This tag has no active contacts. Import history is unchanged.'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {inUse ? (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={onArchiveTag === undefined}
                            leadingIcon={<Archive aria-hidden="true" className="size-4" />}
                            onClick={() => {
                              if (onArchiveTag !== undefined) {
                                setDeleting(null);
                                onArchiveTag(suggestion.tag, suggestion.contact_count);
                              }
                            }}
                          >
                            Archive {suggestion.contact_count}{' '}
                            {suggestion.contact_count === 1 ? 'contact' : 'contacts'}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={mutation.isPending}
                            disabled={mutation.isPending}
                            onClick={() =>
                              mutation.mutate({ action: 'delete', tag: suggestion.tag })
                            }
                          >
                            Delete tag
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={mutation.isPending}
                          onClick={() => {
                            setDeleting(null);
                            setFormError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-all text-sm font-semibold text-ink">{suggestion.tag}</p>
                        <p className="text-xs text-ink-muted">
                          {suggestion.contact_count}{' '}
                          {suggestion.contact_count === 1 ? 'contact' : 'contacts'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Rename tag ${suggestion.tag}`}
                          onClick={() => startEditing(suggestion.tag)}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                          Rename
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete tag ${suggestion.tag}`}
                          onClick={() => confirmDelete(suggestion.tag)}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-ink-muted">
          Rename: if the new name already exists, both tags become one. Delete: removes the tag from
          all contacts. Past imports still show the original tags. Tags with active contacts must be
          archived or renamed first.
        </p>
      </div>
    </FilterSheet>
  );
}
