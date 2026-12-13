'use client';

import { useQuery } from '@tanstack/react-query';
import { Tags, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api-client';

const MAX_TAGS = 40;
const MAX_TAG_LENGTH = 40;

function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

function TagChips({ tags, onRemove }: { tags: string[]; onRemove?: (tag: string) => void }) {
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
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  maxTags?: number;
}) {
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const fieldInputRef = inputRef ?? fallbackInputRef;
  const inputId = useId();
  const errorId = useId();

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    staleTime: 60_000,
  });

  const suggestions = tagsQuery.data?.tags ?? [];
  const normalizedSearch = normalizeTag(search);
  const selected = new Set(value);
  const filtered = suggestions.filter(
    (suggestion) =>
      !selected.has(suggestion.tag) &&
      (normalizedSearch === '' || suggestion.tag.includes(normalizedSearch)),
  );
  const canCreate =
    normalizedSearch.length > 0 &&
    !selected.has(normalizedSearch) &&
    !suggestions.some((suggestion) => suggestion.tag === normalizedSearch);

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
      setError(null);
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

  function removeTag(tag: string): void {
    onChange(value.filter((item) => item !== tag));
    setError(null);
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={inputId}>Search or create a tag</Label>
        <Input
          ref={fieldInputRef}
          id={inputId}
          value={search}
          maxLength={MAX_TAG_LENGTH}
          placeholder="Type a tag and press Enter"
          aria-describedby={error === null ? undefined : errorId}
          aria-invalid={error === null ? undefined : true}
          onChange={(event) => {
            setSearch(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && normalizedSearch.length > 0) {
              event.preventDefault();
              addTag(search);
            }
          }}
        />
        <p className="text-xs text-ink-muted">
          {value.length} of {maxTags} tags selected. Each tag is up to {MAX_TAG_LENGTH} characters.
        </p>
        {error === null ? null : (
          <p id={errorId} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>

      {normalizedSearch.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={value.length >= maxTags}
          onClick={() => addTag(search)}
        >
          {canCreate ? `Create "${normalizedSearch}"` : `Add "${normalizedSearch}"`}
        </Button>
      ) : null}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Selected</h3>
        <TagChips tags={value} onRemove={removeTag} />
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Suggestions</h3>
        {tagsQuery.isPending ? (
          <div className="flex justify-center py-4">
            <Spinner className="size-5" />
          </div>
        ) : tagsQuery.isError ? (
          <p className="text-sm text-ink-secondary">
            Suggestions are unavailable. You can still create a tag above.
          </p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-ink-muted">
            {suggestions.length === 0
              ? 'No tags yet. Create the first one above.'
              : 'No matching tags.'}
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-control border border-line p-1">
            {filtered.map((suggestion) => (
              <li key={suggestion.tag}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-3 text-left text-sm text-ink hover:bg-subtle"
                  onClick={() => addTag(suggestion.tag)}
                >
                  <span>{suggestion.tag}</span>
                  <span className="text-xs text-ink-muted">
                    {suggestion.contact_count} contacts
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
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
      <TagChips tags={value} />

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
