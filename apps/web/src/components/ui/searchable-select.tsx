'use client';

import { Check, ChevronDown, Search } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/utils';

export interface SearchableSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function filterOptions(options: SearchableSelectOption[], query: string): SearchableSelectOption[] {
  const search = query.trim().toLocaleLowerCase();

  return search === ''
    ? options
    : options.filter((option) => option.label.toLocaleLowerCase().includes(search));
}

function firstEnabledIndex(options: SearchableSelectOption[]): number {
  return options.findIndex((option) => !option.disabled);
}

function lastEnabledIndex(options: SearchableSelectOption[]): number {
  for (let index = options.length - 1; index >= 0; index -= 1) {
    if (!options[index]?.disabled) {
      return index;
    }
  }

  return -1;
}

function nextEnabledIndex(
  options: SearchableSelectOption[],
  from: number,
  direction: 1 | -1,
): number {
  if (options.length === 0) {
    return -1;
  }

  let index = from;

  for (let step = 0; step < options.length; step += 1) {
    index = (index + direction + options.length) % options.length;

    if (!options[index]?.disabled) {
      return index;
    }
  }

  return -1;
}

interface SearchableSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

interface PopoverPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search options',
  emptyMessage = 'No matching options.',
  disabled = false,
  className,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: SearchableSelectProps) {
  const listboxId = useId();
  const optionIdPrefix = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(-1);
  const [position, setPosition] = useState<PopoverPosition | null>(null);

  const selected = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  );

  const filtered = useMemo(() => filterOptions(options, query), [options, query]);

  const closeSelect = useCallback(() => {
    setOpen(false);
    setQuery('');
    setHighlighted(-1);
  }, []);

  const openSelect = useCallback(() => {
    if (disabled) {
      return;
    }

    const selectedIndex = options.findIndex((option) => option.value === value && !option.disabled);

    setQuery('');
    setOpen(true);
    setHighlighted(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(options));
  }, [disabled, options, value]);

  const selectOption = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      closeSelect();
      window.requestAnimationFrame(() => inputRef.current?.focus());
    },
    [closeSelect, onChange],
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent): void {
      const target = event.target;

      if (!(target instanceof Node)) {
        return;
      }

      if (wrapperRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }

      closeSelect();
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [closeSelect, open]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    function updatePosition(): void {
      const rect = inputRef.current?.getBoundingClientRect();

      if (rect === undefined) {
        return;
      }

      const margin = 8;
      const width = Math.min(Math.max(rect.width, 224), window.innerWidth - margin * 2);
      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
      const availableHeight = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(120, Math.min(280, availableHeight - 4));
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
      const top = openAbove ? rect.top - maxHeight - 4 : rect.bottom + 4;

      setPosition({ left, top, width, maxHeight });
    }

    function handleScroll(event: Event): void {
      if (event.target instanceof Node && popoverRef.current?.contains(event.target)) {
        return;
      }

      const rect = inputRef.current?.getBoundingClientRect();

      if (rect === undefined || rect.bottom < 0 || rect.top > window.innerHeight) {
        closeSelect();
        return;
      }

      updatePosition();
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [closeSelect, open]);

  useEffect(() => {
    if (!open || highlighted < 0) {
      return;
    }

    optionRefs.current[highlighted]?.scrollIntoView({ block: 'nearest' });
  }, [highlighted, open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (filtered.length === 0) {
      setHighlighted(-1);
      return;
    }

    if (highlighted < 0 || filtered[highlighted]?.disabled === true) {
      setHighlighted(firstEnabledIndex(filtered));
    }
  }, [filtered, highlighted, open]);

  function handleInputChange(event: ChangeEvent<HTMLInputElement>): void {
    const nextQuery = event.target.value;

    setQuery(nextQuery);
    setOpen(true);
    setHighlighted(firstEnabledIndex(filterOptions(options, nextQuery)));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        closeSelect();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();

      if (!open) {
        openSelect();
        return;
      }

      setHighlighted((current) => nextEnabledIndex(filtered, current, 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      if (!open) {
        return;
      }

      event.preventDefault();
      setHighlighted((current) =>
        current < 0 ? lastEnabledIndex(filtered) : nextEnabledIndex(filtered, current, -1),
      );
      return;
    }

    if (event.key === 'Home' && open) {
      event.preventDefault();
      setHighlighted(firstEnabledIndex(filtered));
      return;
    }

    if (event.key === 'End' && open) {
      event.preventDefault();
      setHighlighted(lastEnabledIndex(filtered));
      return;
    }

    if (event.key === 'Enter') {
      if (!open) {
        event.preventDefault();
        openSelect();
        return;
      }

      const highlightedOption = filtered[highlighted];

      if (highlightedOption !== undefined && highlightedOption.disabled !== true) {
        event.preventDefault();
        selectOption(highlightedOption.value);
      }
      return;
    }

    if (event.key === 'Tab') {
      closeSelect();
    }
  }

  const activeOptionId =
    open && highlighted >= 0 && filtered[highlighted] !== undefined
      ? `${optionIdPrefix}-${highlighted}`
      : undefined;

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-activedescendant={activeOptionId}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        className={cn(
          'h-11 w-full rounded-control border border-line-strong bg-surface pl-9 pr-9 text-base text-ink',
          'placeholder:text-ink-muted',
          'aria-[invalid=true]:border-danger',
          'aria-expanded:border-primary',
          'disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text',
          className,
        )}
        disabled={disabled}
        placeholder={open ? searchPlaceholder : placeholder}
        spellCheck={false}
        value={open ? query : (selected?.label ?? '')}
        onBlur={() => {
          window.requestAnimationFrame(() => {
            if (
              !wrapperRef.current?.contains(document.activeElement) &&
              !popoverRef.current?.contains(document.activeElement)
            ) {
              closeSelect();
            }
          });
        }}
        onChange={handleInputChange}
        onClick={() => {
          if (!open) {
            openSelect();
          }
        }}
        onFocus={openSelect}
        onKeyDown={handleKeyDown}
      />
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
      />
      <ChevronDown
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted transition-transform',
          open && 'rotate-180',
        )}
      />

      {mounted && open && position !== null
        ? createPortal(
            <div
              ref={popoverRef}
              id={listboxId}
              role="listbox"
              aria-label={searchPlaceholder}
              className="fixed z-[60] overflow-y-auto overscroll-contain rounded-card border border-line bg-surface p-1 shadow-raised"
              style={{
                top: position.top,
                left: position.left,
                width: position.width,
                maxHeight: position.maxHeight,
              }}
            >
              {filtered.length === 0 ? (
                <div className="px-3 py-2 text-sm text-ink-muted">{emptyMessage}</div>
              ) : (
                filtered.map((option, index) => {
                  const isSelected = option.value === value;
                  const isHighlighted = index === highlighted;

                  return (
                    <div
                      key={option.value}
                      ref={(element) => {
                        optionRefs.current[index] = element;
                      }}
                      id={`${optionIdPrefix}-${index}`}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled === true ? true : undefined}
                      className={cn(
                        'flex min-h-11 items-center justify-between gap-3 rounded-control px-3 text-sm text-ink',
                        option.disabled === true
                          ? 'cursor-not-allowed text-ink-muted'
                          : 'cursor-pointer',
                        isHighlighted && option.disabled !== true && 'bg-subtle',
                        isSelected && 'font-semibold text-primary',
                        isSelected && option.disabled === true && 'text-ink-muted',
                      )}
                      onClick={() => {
                        if (option.disabled !== true) {
                          selectOption(option.value);
                        }
                      }}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => {
                        if (option.disabled !== true) {
                          setHighlighted(index);
                        }
                      }}
                    >
                      <span className="truncate">{option.label}</span>
                      {isSelected ? <Check aria-hidden="true" className="size-4 shrink-0" /> : null}
                    </div>
                  );
                })
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
