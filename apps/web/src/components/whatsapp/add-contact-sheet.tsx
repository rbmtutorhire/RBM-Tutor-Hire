'use client';

import type { WhatsappContact, WhatsappContactCreate } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSnackbar } from '@/components/ui/snackbar';
import { TagPickerFields } from '@/components/whatsapp/import-tags-picker';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';

const MAX_NAME = 100;
const MAX_EMAIL = 320;
const MAX_TAGS = 40;

interface AddContactForm {
  full_name: string;
  phone: string;
  email: string;
  tags: string[];
  opt_in: boolean | null;
}

interface DuplicateContact {
  contactId: string | null;
  archived: boolean;
  message: string;
}

function emptyForm(): AddContactForm {
  return {
    full_name: '',
    phone: '',
    email: '',
    tags: [],
    opt_in: null,
  };
}

function composeIndianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');

  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }

  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  return /^[6-9][0-9]{9}$/.test(digits) ? `+91${digits}` : null;
}

function errorMessage(error: unknown): string | null {
  if (error === null || error === undefined) {
    return null;
  }

  return error instanceof ApiError ? error.message : 'The contact could not be added.';
}

function duplicateFrom(error: unknown): DuplicateContact | null {
  if (!(error instanceof ApiError) || error.code !== 'CONTACT_EXISTS') {
    return null;
  }

  const contactId = error.details?.['contact_id'];

  return {
    contactId: typeof contactId === 'string' ? contactId : null,
    archived: error.details?.['archived'] === true,
    message: error.message,
  };
}

export function AddContactSheet({
  open,
  onClose,
  onCreated,
  onOpenExisting,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (contact: WhatsappContact) => void;
  onOpenExisting: (contactId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const nameRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<AddContactForm>(emptyForm);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [duplicate, setDuplicate] = useState<DuplicateContact | null>(null);

  useEffect(() => {
    if (open) {
      setForm(emptyForm());
      setFormErrors({});
      setDuplicate(null);
    }
  }, [open]);

  const createMutation = useMutation({
    mutationFn: (body: WhatsappContactCreate) => api.admin.whatsapp.contacts.create(body),
    onSuccess: async (contact) => {
      success('Contact added', `${contact.full_name ?? contact.phone_e164} is ready to message.`);
      onCreated(contact);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['whatsapp', 'contact-tags'] }),
      ]);
    },
    onError: (error) => {
      setFormErrors(fieldErrors(error));
      setDuplicate(duplicateFrom(error));
    },
  });

  useEffect(() => {
    if (Object.keys(formErrors).length > 0 || createMutation.isError) {
      revealFirstError(contentRef.current);
    }
  }, [formErrors, createMutation.isError]);

  function updateForm(field: 'full_name' | 'phone' | 'email', value: string): void {
    setForm((current) => ({ ...current, [field]: value }));
    setFormErrors((current) => {
      const key = field === 'phone' ? 'phone_e164' : field;

      if (current[key] === undefined) {
        return current;
      }

      const next = { ...current };
      delete next[key];
      return next;
    });
    setDuplicate(null);

    if (createMutation.isError) {
      createMutation.reset();
    }
  }

  function updateTags(tags: string[]): void {
    setForm((current) => ({ ...current, tags }));
    setDuplicate(null);

    if (createMutation.isError) {
      createMutation.reset();
    }
  }

  function updateOptIn(value: boolean): void {
    setForm((current) => ({ ...current, opt_in: value }));
    setFormErrors((current) => {
      if (current['opt_in'] === undefined) {
        return current;
      }

      const next = { ...current };
      delete next['opt_in'];
      return next;
    });
    setDuplicate(null);

    if (createMutation.isError) {
      createMutation.reset();
    }
  }

  function submit(): void {
    if (createMutation.isPending) {
      return;
    }

    const errors: Record<string, string> = {};
    const name = form.full_name.trim();
    const email = form.email.trim();
    const phone = composeIndianPhone(form.phone);

    if (name === '') {
      errors['full_name'] = 'Enter a name.';
    } else if (name.length > MAX_NAME) {
      errors['full_name'] = `Name must be ${MAX_NAME} characters or fewer.`;
    }

    if (form.phone.trim() === '') {
      errors['phone_e164'] = 'Enter a phone number.';
    } else if (phone === null) {
      errors['phone_e164'] = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
    }

    if (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors['email'] = 'Enter a valid email address.';
    } else if (email.length > MAX_EMAIL) {
      errors['email'] = `Email must be ${MAX_EMAIL} characters or fewer.`;
    }

    if (form.tags.length > MAX_TAGS) {
      errors['tags'] = `You can assign at most ${MAX_TAGS} tags.`;
    }

    if (form.opt_in === null) {
      errors['opt_in'] = 'Choose whether this contact opted in.';
    }

    if (form.opt_in === null || phone === null || Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});
    setDuplicate(null);
    createMutation.mutate({
      phone_e164: phone,
      full_name: name,
      ...(email === '' ? {} : { email }),
      ...(form.tags.length === 0 ? {} : { tags: form.tags }),
      opt_in: form.opt_in,
    });
  }

  const generalError = createMutation.error === null ? null : errorMessage(createMutation.error);
  const fieldErrorCount = Object.keys(formErrors).length;

  return (
    <FilterSheet
      open={open}
      title="Add contact"
      description="Create a contact individually. The phone number cannot be changed later."
      submitLabel="Add contact"
      resetLabel="Cancel"
      submitLoading={createMutation.isPending}
      submitDisabled={createMutation.isPending}
      initialFocusRef={nameRef}
      onClose={onClose}
      onReset={onClose}
      onSubmit={submit}
    >
      <div ref={contentRef} className="space-y-5">
        {duplicate !== null ? (
          <Alert variant="error" title="This number already exists">
            <p>{duplicate.message}</p>
            {duplicate.archived ? (
              <p className="mt-2">
                Open the archived view, select this contact and restore it with the tags you need.
              </p>
            ) : duplicate.contactId !== null ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 min-h-11"
                onClick={() => {
                  if (duplicate.contactId !== null) {
                    onOpenExisting(duplicate.contactId);
                  }
                }}
              >
                Open existing contact
              </Button>
            ) : null}
          </Alert>
        ) : generalError !== null && fieldErrorCount === 0 ? (
          <Alert variant="error" title="Contact could not be added">
            {generalError}
          </Alert>
        ) : null}

        <FormField id="add-contact-name" label="Name" error={formErrors['full_name']}>
          <Input
            ref={nameRef}
            value={form.full_name}
            maxLength={MAX_NAME}
            autoComplete="name"
            placeholder="Enter name"
            onChange={(event) => updateForm('full_name', event.target.value)}
          />
        </FormField>

        <div className="space-y-1.5">
          <Label htmlFor="add-contact-phone">Phone number</Label>
          <div className="flex">
            <span
              aria-hidden="true"
              className="flex h-11 shrink-0 items-center rounded-l-control border border-r-0 border-line-strong bg-subtle px-3 text-sm font-semibold text-ink-secondary"
            >
              +91
            </span>
            <Input
              id="add-contact-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              className="rounded-l-none"
              value={form.phone}
              placeholder="Enter 10-digit number"
              aria-invalid={formErrors['phone_e164'] === undefined ? undefined : true}
              aria-describedby={
                formErrors['phone_e164'] === undefined
                  ? 'add-contact-phone-hint'
                  : 'add-contact-phone-error'
              }
              onChange={(event) => updateForm('phone', event.target.value)}
            />
          </div>
          {formErrors['phone_e164'] === undefined ? (
            <p id="add-contact-phone-hint" className="text-xs text-ink-muted">
              Spaces and dashes are ignored. A leading 0 is removed.
            </p>
          ) : (
            <p id="add-contact-phone-error" className="text-sm text-danger">
              {formErrors['phone_e164']}
            </p>
          )}
        </div>

        <FormField id="add-contact-email" label="Email" optional error={formErrors['email']}>
          <Input
            type="email"
            value={form.email}
            maxLength={MAX_EMAIL}
            autoComplete="email"
            placeholder="Enter email"
            onChange={(event) => updateForm('email', event.target.value)}
          />
        </FormField>

        <div className="space-y-2">
          <TagPickerFields
            value={form.tags}
            onChange={updateTags}
            maxTags={MAX_TAGS}
            searchLabel="Add tags"
            placeholder="Search tags"
            selectedLabel="Selected tags"
            suggestionsLabel="Tag suggestions"
          />
          {formErrors['tags'] === undefined ? null : (
            <p id="add-contact-tags-error" role="alert" className="text-sm text-danger">
              {formErrors['tags']}
            </p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">WhatsApp opted</legend>
          <div className="flex flex-wrap gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 text-sm text-ink">
              <input
                type="radio"
                name="add-contact-opt-in"
                className="size-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                aria-invalid={formErrors['opt_in'] === undefined ? undefined : true}
                aria-describedby={
                  formErrors['opt_in'] === undefined ? undefined : 'add-contact-opt-in-error'
                }
                checked={form.opt_in === true}
                onChange={() => updateOptIn(true)}
              />
              Yes
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 text-sm text-ink">
              <input
                type="radio"
                name="add-contact-opt-in"
                className="size-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                checked={form.opt_in === false}
                onChange={() => updateOptIn(false)}
              />
              No
            </label>
          </div>
          {formErrors['opt_in'] === undefined ? (
            <p className="text-xs text-ink-muted">
              Only choose Yes when this person agreed to receive marketing messages.
            </p>
          ) : (
            <p id="add-contact-opt-in-error" role="alert" className="text-sm text-danger">
              {formErrors['opt_in']}
            </p>
          )}
        </fieldset>
      </div>
    </FilterSheet>
  );
}
