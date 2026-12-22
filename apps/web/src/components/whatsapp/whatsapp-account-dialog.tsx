'use client';

import {
  isValidWhatsappTimezone,
  type WhatsappAccount,
  type WhatsappAccountCreate,
  type WhatsappAccountUpdate,
} from '@rbm/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError, fieldErrors } from '@/lib/api-client';

const fallbackTimezones = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
];

function timezoneOptions(current: string): Array<{ value: string; label: string }> {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: 'timeZone') => string[] };
  const zones = new Set<string>(intl.supportedValuesOf?.('timeZone') ?? fallbackTimezones);

  zones.add('Asia/Kolkata');
  zones.add('UTC');

  if (current !== '') {
    zones.add(current);
  }

  return [...zones]
    .sort((left, right) => left.localeCompare(right))
    .map((zone) => ({ value: zone, label: zone }));
}

interface WhatsappAccountDialogProps {
  open: boolean;
  account: WhatsappAccount | null;
  onClose: () => void;
  onSaved: (account: WhatsappAccount) => void;
}

export function WhatsappAccountDialog({
  open,
  account,
  onClose,
  onSaved,
}: WhatsappAccountDialogProps) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const titleId = useId();
  const nameId = useId();
  const timezoneId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  const [name, setName] = useState(account?.name ?? '');
  const [timezone, setTimezone] = useState(account?.timezone ?? 'Asia/Kolkata');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const editing = account !== null;

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setName(account?.name ?? '');
    setTimezone(account?.timezone ?? 'Asia/Kolkata');
    setErrors({});
    setSubmitError(null);
    setSubmitting(false);
    submittingRef.current = false;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => nameRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!submittingRef.current) {
          closeRef.current();
        }
        return;
      }

      if (event.key !== 'Tab' || panelRef.current === null) {
        return;
      }

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [account, open]);

  const timezoneSelectOptions = useMemo(
    () => timezoneOptions(account?.timezone ?? 'Asia/Kolkata'),
    [account?.timezone],
  );

  if (!open) {
    return null;
  }

  function close(): void {
    if (!submittingRef.current) {
      onClose();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    const trimmedName = name.trim();
    const nextErrors: Record<string, string> = {};

    if (trimmedName === '') {
      nextErrors.name = 'Enter an account name.';
    } else if (trimmedName.length > 80) {
      nextErrors.name = 'Account name must be 80 characters or fewer.';
    }

    if (!isValidWhatsappTimezone(timezone)) {
      nextErrors.timezone = 'Select a valid IANA timezone.';
    }

    setErrors(nextErrors);
    setSubmitError(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      let saved: WhatsappAccount;

      if (account === null) {
        const body: WhatsappAccountCreate = { name: trimmedName, timezone };
        saved = await api.admin.whatsapp.accounts.create(body);
      } else {
        const body: WhatsappAccountUpdate = { name: trimmedName, timezone };
        saved = await api.admin.whatsapp.accounts.update(account.account_id, body);
      }

      await queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'accounts'] });
      success(account === null ? 'Account created' : 'Account updated');
      onSaved(saved);
      onClose();
    } catch (error) {
      const nextFieldErrors = fieldErrors(error);

      if (error instanceof ApiError && error.code === 'ACCOUNT_NAME_EXISTS') {
        nextFieldErrors.name = error.message;
      }

      setErrors(nextFieldErrors);
      setSubmitError(
        error instanceof ApiError ? error.message : 'The account could not be saved. Try again.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="h-dvh w-full max-w-lg overflow-y-auto rounded-t-card border border-line bg-surface p-5 shadow-raised sm:h-auto sm:rounded-card sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id={titleId} className="text-lg font-semibold text-ink">
              {editing ? 'Edit account' : 'New account'}
            </h2>
            <p className="text-sm leading-6 text-ink-secondary">
              {editing
                ? 'Update the brand name or the timezone used for daily sending limits.'
                : 'Create a brand account. Each account has separate contacts, templates, campaigns, inbox and settings.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
            onClick={close}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)} noValidate>
          {submitError !== null ? (
            <Alert variant="error" title="Could not save the account">
              {submitError}
            </Alert>
          ) : null}
          <FormField id={nameId} label="Account name" error={errors.name}>
            <Input
              ref={nameRef}
              value={name}
              maxLength={80}
              autoComplete="off"
              placeholder="For example, RBMTutorHire"
              onChange={(event) => {
                setName(event.target.value);
                setSubmitError(null);
              }}
            />
          </FormField>
          <FormField
            id={timezoneId}
            label="Timezone"
            error={errors.timezone}
            hint="Daily sending windows and midnight resumes follow this timezone."
          >
            <SearchableSelect
              id={timezoneId}
              value={timezone}
              options={timezoneSelectOptions}
              onChange={(value) => {
                setTimezone(value);
                setSubmitError(null);
              }}
              placeholder="Select a timezone"
              searchPlaceholder="Search timezones"
              emptyMessage="No matching timezones."
              aria-invalid={errors.timezone !== undefined}
            />
          </FormField>
          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              disabled={submitting}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" className="min-h-11 w-full sm:w-auto" loading={submitting}>
              {editing ? 'Save changes' : 'Create account'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
