'use client';

import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import type { SearchableSelectOption } from '@/components/ui/searchable-select';
import { cn } from '@/lib/utils';

interface SearchableMultiSelectProps {
  id?: string;
  values: string[];
  onChange: (values: string[]) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export function SearchableMultiSelect({
  id,
  values,
  onChange,
  options,
  placeholder = 'Select options',
  searchPlaceholder = 'Search options',
  emptyMessage = 'No matching options.',
  disabled = false,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: SearchableMultiSelectProps) {
  const generatedId = useId();
  const panelId = `${id ?? generatedId}-panel`;
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open || disabled) return;
    searchRef.current?.focus();
  }, [disabled, open]);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery('');
    }
  }, [disabled]);

  const selectedValues = useMemo(() => new Set(values), [values]);
  const selectedOptions = useMemo(
    () => options.filter((option) => selectedValues.has(option.value)),
    [options, selectedValues],
  );
  const filteredOptions = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (normalized === '') return options;

    return options.filter((option) => option.label.toLowerCase().includes(normalized));
  }, [options, query]);

  const summary =
    selectedOptions.length === 0
      ? placeholder
      : selectedOptions.length <= 2
        ? selectedOptions.map((option) => option.label).join(', ')
        : `${selectedOptions.length} selected`;

  function toggleOption(optionValue: string): void {
    const next = new Set(selectedValues);

    if (next.has(optionValue)) {
      next.delete(optionValue);
    } else {
      next.add(optionValue);
    }

    onChange(options.filter((option) => next.has(option.value)).map((option) => option.value));
  }

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        id={id}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="true"
        aria-describedby={describedBy}
        aria-invalid={invalid}
        disabled={disabled}
        onClick={() => {
          setOpen((current) => !current);
          setQuery('');
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            setQuery('');
          }
        }}
        className={cn(
          'flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-surface px-3 text-left text-sm text-ink',
          'aria-[invalid=true]:border-danger',
          'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text',
        )}
      >
        <span
          title={selectedOptions.length > 0 ? summary : undefined}
          className={cn('truncate', selectedOptions.length === 0 && 'text-ink-muted')}
        >
          {summary}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-ink-muted transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && !disabled ? (
        <div
          id={panelId}
          className="mt-1 space-y-2 rounded-control border border-line bg-surface p-2 shadow-raised"
        >
          <div className="relative">
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              className="pr-9 pl-9"
            />
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
            />
          </div>

          <div
            role="group"
            aria-label={searchPlaceholder}
            className="max-h-56 space-y-0.5 overflow-y-auto overscroll-contain"
          >
            {filteredOptions.length === 0 ? (
              <p className="px-2 py-2 text-sm text-ink-muted">{emptyMessage}</p>
            ) : (
              filteredOptions.map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 text-sm text-ink hover:bg-subtle',
                    option.disabled === true && 'cursor-not-allowed text-ink-muted opacity-60',
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-accent disabled:cursor-not-allowed"
                    checked={selectedValues.has(option.value)}
                    disabled={option.disabled === true}
                    onChange={() => toggleOption(option.value)}
                  />
                  <span className="min-w-0 break-words">{option.label}</span>
                </label>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
