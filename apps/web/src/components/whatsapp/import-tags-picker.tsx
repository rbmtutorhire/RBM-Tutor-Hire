'use client';

import type { WhatsappTagColor } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Tags, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { tagDotClasses } from '@/components/whatsapp/tag-color';
import { api, ApiError } from '@/lib/api-client';

const MAX_TAGS = 40;
const MAX_TAG_LENGTH = 40;

function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

function TagDot({ color }: { color: WhatsappTagColor | null | undefined }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2 shrink-0 rounded-full ${tagDotClasses(color)}`}
    />
  );
}

function TagChips({
  tags,
  onRemove,
  colorFor,
}: {
  tags: string[];
  onRemove?: (tag: string) => void;
  colorFor?: (tag: string) => WhatsappTagColor | null | undefined;
}) {
  if (tags.length === 0) {
    return <p className="text-sm text-ink-muted">No tags selected.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Selected tags">
      {tags.map((tag) => (
        <li
          key={tag}
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-subtle px-3 text-xs font-medium text-ink"
        >
          <TagDot color={colorFor?.(tag)} />
          {tag}
          {onRemove === undefined ? null : (
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              className="-mr-2 inline-flex size-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink"
              onClick={() => onRemove(tag)}
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function TagPickerFields({
  value,
  onChange,
  inputRef,
  maxTags = MAX_TAGS,
  searchLabel = 'Search or create a tag',
  placeholder = 'Type a tag and press Enter',
  selectedLabel = 'Selected',
  suggestionsLabel = 'Suggestions',
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  maxTags?: number;
  searchLabel?: string;
  placeholder?: string;
  selectedLabel?: string;
  suggestionsLabel?: string;
}) {
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const fieldInputRef = inputRef ?? fallbackInputRef;
  const inputId = useId();
  const errorId = useId();
  const listId = useId();

  const queryClient = useQueryClient();

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    staleTime: 60_000,
  });

  const createTag = useMutation({
    mutationFn: (tag: string) => api.admin.whatsapp.tags.create({ tag }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
  });

  const suggestions = tagsQuery.data?.tags ?? [];
  const selected = new Set(value);
  const normalizedSearch = normalizeTag(search);
  const filtered = suggestions.filter(
    (suggestion) =>
      !selected.has(suggestion.tag) &&
      (normalizedSearch === '' || suggestion.tag.includes(normalizedSearch)),
  );
  const colorByTag = new Map(suggestions.map((suggestion) => [suggestion.tag, suggestion.color]));
  const canCreate =
    normalizedSearch.length > 0 &&
    !selected.has(normalizedSearch) &&
    !suggestions.some((suggestion) => suggestion.tag === normalizedSearch);
  const showList = normalizedSearch.length > 0;

  useEffect(() => {
    setActiveIndex(-1);
  }, [search, value.length]);

  function addTag(raw: string): void {
    const tag = normalizeTag(raw);

    if (tag.length === 0) {
      setError('Enter a tag before adding it.');
      return;
    }

    if (tag.length > MAX_TAG_LENGTH) {
      setError(`A tag can be at most ${MAX_TAG_LENGTH} characters.`);
      return;
    }

    if (selected.has(tag)) {
      setSearch('');
      setError('That tag is already added.');
      return;
    }

    if (value.length >= maxTags) {
      setError(`You can select at most ${maxTags} tags.`);
      return;
    }

    onChange([...value, tag]);
    setSearch('');
    setError(null);
  }

  function createAndAdd(raw: string): void {
    const tag = normalizeTag(raw);

    if (tag.length === 0) {
      setError('Enter a tag before adding it.');
      return;
    }

    if (tag.length > MAX_TAG_LENGTH) {
      setError(`A tag can be at most ${MAX_TAG_LENGTH} characters.`);
      return;
    }

    if (selected.has(tag)) {
      setSearch('');
      setError('That tag is already added.');
      return;
    }

    if (value.length >= maxTags) {
      setError(`You can select at most ${maxTags} tags.`);
      return;
    }

    createTag.mutate(tag, {
      onSuccess: () => addTag(tag),
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'TAG_ALREADY_EXISTS') {
          addTag(tag);
          return;
        }

        setError(error instanceof ApiError ? error.message : 'The tag could not be created.');
      },
    });
  }

  function removeTag(tag: string): void {
    onChange(value.filter((item) => item !== tag));
    setError(null);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
      return;
    }

    if (event.key === 'ArrowUp' && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const active = activeIndex >= 0 ? filtered[activeIndex] : undefined;

      if (active !== undefined) {
        addTag(active.tag);
        return;
      }

      if (normalizedSearch.length > 0) {
        addTag(search);
      }

      return;
    }

    if (event.key === 'Escape') {
      setSearch('');
      setActiveIndex(-1);
      setError(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={inputId}>{searchLabel}</Label>
        <Input
          ref={fieldInputRef}
          id={inputId}
          value={search}
          maxLength={MAX_TAG_LENGTH}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={showList}
          aria-controls={showList ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
          }
          aria-describedby={error === null ? undefined : errorId}
          aria-invalid={error === null ? undefined : true}
          onChange={(event) => {
            setSearch(event.target.value);
            setError(null);
          }}
          onKeyDown={handleKeyDown}
        />
        <p className="text-xs text-ink-muted">
          {value.length} of {maxTags} tags selected. Each tag is up to {MAX_TAG_LENGTH} characters.
        </p>
        {error === null ? null : (
          <p id={errorId} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {showList ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={suggestionsLabel}
            className="max-h-56 space-y-1 overflow-y-auto rounded-control border border-line bg-surface p-1 shadow-raised"
          >
            {tagsQuery.isPending ? (
              <li className="flex justify-center py-3">
                <Spinner className="size-4" />
              </li>
            ) : tagsQuery.isError ? (
              <li className="px-3 py-2 text-sm text-ink-secondary">
                Suggestions are unavailable. You can still add this tag.
              </li>
            ) : filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-ink-muted">
                {selected.has(normalizedSearch)
                  ? 'That tag is already added.'
                  : `No matching tags yet. Press Enter to add, or use Create to save "${normalizedSearch}" for reuse.`}
              </li>
            ) : (
              filtered.map((suggestion, index) => (
                <li key={suggestion.tag} role="none">
                  <button
                    type="button"
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-3 text-left text-sm text-ink hover:bg-subtle ${
                      index === activeIndex ? 'bg-subtle' : ''
                    }`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => addTag(suggestion.tag)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <TagDot color={suggestion.color} />
                      <span className="break-all">{suggestion.tag}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-muted">
                      {suggestion.contact_count}{' '}
                      {suggestion.contact_count === 1 ? 'contact' : 'contacts'}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      {normalizedSearch.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          loading={createTag.isPending}
          disabled={value.length >= maxTags || createTag.isPending}
          onClick={() => {
            if (canCreate) {
              createAndAdd(search);
            } else {
              addTag(search);
            }
          }}
        >
          {canCreate ? `Create "${normalizedSearch}"` : `Add "${normalizedSearch}"`}
        </Button>
      ) : null}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">{selectedLabel}</h3>
        <TagChips tags={value} onRemove={removeTag} colorFor={(tag) => colorByTag.get(tag)} />
      </div>
    </div>
  );
}

export function ImportTagsPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    staleTime: 60_000,
  });

  const colorByTag = new Map(
    (tagsQuery.data?.tags ?? []).map((suggestion) => [suggestion.tag, suggestion.color]),
  );

  useEffect(() => {
    if (open) {
      setDraft(value);
    }
  }, [open, value]);

  function save(): void {
    onChange(draft);
    setOpen(false);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Tags for imported contacts</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <Tags aria-hidden="true" className="size-4" />
          {value.length === 0 ? 'Add tags' : 'Edit tags'}
        </Button>
      </div>
      <p className="text-xs text-ink-muted">
        Required. Choose at least one tag before previewing. Tags apply only to contacts created by
        this import; existing contacts are skipped unchanged.
      </p>
      <TagChips tags={value} colorFor={(tag) => colorByTag.get(tag)} />

      <FilterSheet
        open={open}
        title="Tags for imported contacts"
        description="Choose existing tags or create a new one. Tags are saved in lower case."
        submitLabel="Add tags"
        resetLabel="Cancel"
        initialFocusRef={inputRef}
        onClose={() => setOpen(false)}
        onReset={() => {
          setDraft([]);
          setOpen(false);
        }}
        onSubmit={save}
      >
        <TagPickerFields value={draft} onChange={setDraft} inputRef={inputRef} />
      </FilterSheet>
    </div>
  );
}
