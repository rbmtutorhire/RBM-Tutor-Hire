'use client';

import { ChevronDown, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  createComboboxItems,
} from '@/components/ui/combobox';
import { cn } from '@/lib/utils';

export interface SearchableSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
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
  'aria-label'?: string;
  'aria-labelledby'?: string;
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
  'aria-label': ariaLabel,
  'aria-labelledby': labelledBy,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const items = useMemo(
    () =>
      createComboboxItems(options, {
        getValue: (option) => option.value,
        getLabel: (option) => option.label,
      }),
    [options],
  );
  const selected = options.find((option) => option.value === value);

  return (
    <Combobox
      items={items}
      value={selected !== undefined ? value : null}
      onValueChange={(nextValue) => {
        onChange(typeof nextValue === 'string' ? nextValue : '');
      }}
      open={open}
      onOpenChange={setOpen}
      onInputValueChange={(nextValue, eventDetails) => {
        if (!disabled && eventDetails.reason === 'input-change' && String(nextValue).length > 0) {
          setOpen(true);
        }
      }}
      disabled={disabled}
      itemToStringLabel={() => selected?.label ?? ''}
    >
      <div
        className="relative"
        onFocus={() => {
          if (!disabled) {
            setOpen(true);
          }
        }}
      >
        <ComboboxInput
          id={id}
          className={cn('h-11 pr-9 pl-9', className)}
          placeholder={open ? searchPlaceholder : placeholder}
          disabled={disabled}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-label={ariaLabel}
          aria-labelledby={labelledBy}
          autoComplete="off"
          spellCheck={false}
        />
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
        />
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-muted transition-transform',
            open && 'rotate-180',
          )}
        />
      </div>
      <ComboboxContent sideOffset={4}>
        <ComboboxEmpty>
          <div className="px-3 py-2">{emptyMessage}</div>
        </ComboboxEmpty>
        <ComboboxList aria-label={ariaLabel ?? placeholder} aria-labelledby={labelledBy}>
          {(option: SearchableSelectOption) => (
            <ComboboxItem key={option.value} value={option.value} disabled={option.disabled}>
              <span className="truncate">{option.label}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
