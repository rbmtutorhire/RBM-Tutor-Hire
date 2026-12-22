'use client';

import type {
  WhatsappContactDetail,
  WhatsappContactUpdate,
  WhatsappTagColor,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useSnackbar } from '@/components/ui/snackbar';
import { ContactTagsDialog } from '@/components/whatsapp/contact-tags-dialog';
import { tagChipClasses, tagDotClasses } from '@/components/whatsapp/tag-color';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const suppressionReasons = [
  { value: 'manual', label: 'Manual suppression' },
  { value: 'opt_out', label: 'Opted out' },
  { value: 'undeliverable', label: 'Undeliverable' },
] as const;

type SuppressionReason = (typeof suppressionReasons)[number]['value'];

interface ContactFormState {
  audience_id: string;
  full_name: string;
  email: string;
  city: string;
}

function formatDate(value: string | null): string {
  return value === null ? 'Never' : dateFormatter.format(new Date(value));
}

function stateTone(active: boolean): string {
  return active ? 'bg-success-soft text-success' : 'bg-subtle text-ink-secondary';
}

function errorMessage(error: unknown): string | null {
  if (error === null || error === undefined) {
    return null;
  }

  return error instanceof ApiError ? error.message : 'The contact could not be updated.';
}

function detailToForm(detail: WhatsappContactDetail): ContactFormState {
  return {
    audience_id: detail.audience_id ?? '',
    full_name: detail.full_name ?? '',
    email: detail.email ?? '',
    city: detail.city ?? '',
  };
}

export function ContactSheet({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { audiences, refreshAudiences } = useWhatsappAccount();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [form, setForm] = useState<ContactFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [optInOpen, setOptInOpen] = useState(false);
  const [suppressOpen, setSuppressOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [suppressionReason, setSuppressionReason] = useState<SuppressionReason>('manual');
  const [suppressionError, setSuppressionError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: whatsappQueryKey('contact', contactId),
    queryFn: () => api.admin.whatsapp.contacts.get(contactId),
  });

  useEffect(() => {
    if (detailQuery.data !== undefined) {
      setForm(detailToForm(detailQuery.data));
      setFormErrors({});
    }
  }, [detailQuery.data]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (optInOpen || suppressOpen || tagsOpen) {
          return;
        }

        event.preventDefault();
        onClose();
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
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [onClose, optInOpen, suppressOpen, tagsOpen]);

  const updateMutation = useMutation({
    mutationFn: (body: WhatsappContactUpdate) =>
      api.admin.whatsapp.contacts.update(contactId, body),
    onSuccess: async () => {
      success('Contact updated');
      await Promise.all([
        refreshAudiences(),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'contact', contactId],
        }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] }),
      ]);
    },
    onError: (error) => setFormErrors(fieldErrors(error)),
  });

  const optInMutation = useMutation({
    mutationFn: () =>
      api.admin.whatsapp.contacts.update(contactId, {
        opt_in: true,
        opt_in_source: 'manual',
        is_suppressed: false,
        suppression_reason: null,
      }),
    onSuccess: async () => {
      setOptInOpen(false);
      success('Contact opted in', 'Consent was recorded and any suppression was cleared.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'contact', contactId],
        }),
      ]);
    },
  });

  const suppressMutation = useMutation({
    mutationFn: (reason: SuppressionReason) =>
      api.admin.whatsapp.contacts.update(contactId, {
        is_suppressed: true,
        suppression_reason: reason,
      }),
    onSuccess: async () => {
      setSuppressOpen(false);
      setSuppressionError(null);
      success('Contact suppressed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'contact', contactId],
        }),
      ]);
    },
    onError: (error) => setSuppressionError(errorMessage(error)),
  });

  const clearSuppressionMutation = useMutation({
    mutationFn: () =>
      api.admin.whatsapp.contacts.update(contactId, {
        is_suppressed: false,
        suppression_reason: null,
      }),
    onSuccess: async () => {
      success('Suppression cleared');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'contact', contactId],
        }),
      ]);
    },
  });

  function updateForm(field: keyof ContactFormState, value: string): void {
    setForm((current) => (current === null ? current : { ...current, [field]: value }));
    setFormErrors((current) => {
      if (current[field] === undefined) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleSave(): void {
    if (form === null) {
      return;
    }

    const errors: Record<string, string> = {};
    const name = form.full_name.trim();

    if (name.length > 100) {
      errors.full_name = 'Name must be 100 characters or fewer.';
    }

    const email = form.email.trim();

    if (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Enter a valid email address.';
    }

    if (form.city.trim().length > 120) {
      errors.city = 'City must be 120 characters or fewer.';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    updateMutation.mutate({
      ...(form.audience_id === '' ? {} : { audience_id: form.audience_id }),
      full_name: name === '' ? null : name,
      email: email === '' ? null : email,
      city: form.city.trim() === '' ? null : form.city.trim(),
    });
  }

  useEffect(() => {
    if (Object.keys(formErrors).length > 0 || updateMutation.isError) {
      revealFirstError(contentRef.current);
    }
  }, [formErrors, updateMutation.isError]);

  const detail = detailQuery.data;
  const updateError = errorMessage(updateMutation.error);
  const clearError = errorMessage(clearSuppressionMutation.error);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-[100dvh] w-full max-w-md flex-col border-l border-line bg-surface shadow-raised"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line p-3.5">
          <div className="space-y-0.5">
            <h2 id={titleId} className="text-[15px] font-semibold text-ink">
              {detail?.full_name ?? 'Contact'}
            </h2>
            <p className="text-xs text-ink-secondary">
              {detail?.phone_e164 ?? 'Loading contact...'}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close contact"
            className="-m-1.5 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>

        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto p-3.5">
          {detailQuery.isPending ? (
            <div className="flex justify-center py-12">
              <Spinner className="size-5" />
            </div>
          ) : detailQuery.isError ? (
            <Alert variant="error" title="Contact could not be loaded">
              <p>{errorMessage(detailQuery.error)}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 min-h-11 text-[11px]"
                onClick={() => void detailQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : detail === undefined || form === null ? (
            <Alert variant="error" title="Contact not found">
              This contact no longer exists.
            </Alert>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${stateTone(detail.opt_in)}`}
                >
                  {detail.opt_in ? 'Opted in' : 'Not opted in'}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${stateTone(
                    !detail.is_suppressed,
                  )}`}
                >
                  {detail.is_suppressed ? 'Suppressed' : 'Not suppressed'}
                </span>
              </div>

              {detail.is_suppressed ? (
                <Alert variant="warning" title="Sending is blocked for this contact">
                  <p>
                    Reason: <span className="font-semibold">{detail.suppression_reason}</span>.
                    Clearing suppression does not change marketing consent.
                  </p>
                </Alert>
              ) : null}

              {optInMutation.error !== null ? (
                <Alert variant="error" title="Opt-in failed">
                  {errorMessage(optInMutation.error)}
                </Alert>
              ) : null}

              {clearError !== null ? (
                <Alert variant="error" title="Suppression could not be cleared">
                  {clearError}
                </Alert>
              ) : null}

              <section className="space-y-2.5" aria-labelledby="contact-profile-heading">
                <h3 id="contact-profile-heading" className="text-xs font-semibold text-ink">
                  Profile
                </h3>
                <FormField id="contact-phone" label="Phone">
                  <Input
                    id="contact-phone"
                    className="h-11 text-xs"
                    value={detail.phone_e164}
                    readOnly
                    disabled
                  />
                </FormField>
                <FormField
                  id="contact-audience"
                  label="Audience"
                  error={formErrors.audience_id}
                  hint="Moving a contact also moves its inbox conversations. Historical campaigns keep their original audience."
                >
                  <Select
                    id="contact-audience"
                    className="h-11 text-xs"
                    value={form.audience_id}
                    disabled={updateMutation.isPending}
                    onChange={(event) => updateForm('audience_id', event.target.value)}
                  >
                    {form.audience_id === '' ? (
                      <option value="">Unassigned until you choose an audience</option>
                    ) : null}
                    {audiences
                      .filter(
                        (audience) =>
                          audience.is_active || audience.audience_id === form.audience_id,
                      )
                      .map((audience) => (
                        <option
                          key={audience.audience_id}
                          value={audience.audience_id}
                          disabled={!audience.is_active}
                        >
                          {audience.name}
                          {audience.is_active ? '' : ' (inactive)'}
                        </option>
                      ))}
                  </Select>
                </FormField>
                <FormField id="contact-name" label="Full name" error={formErrors.full_name}>
                  <Input
                    id="contact-name"
                    className="h-11 text-xs"
                    value={form.full_name}
                    maxLength={100}
                    onChange={(event) => updateForm('full_name', event.target.value)}
                  />
                </FormField>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField id="contact-email" label="Email" optional error={formErrors.email}>
                    <Input
                      id="contact-email"
                      className="h-11 text-xs"
                      type="email"
                      value={form.email}
                      onChange={(event) => updateForm('email', event.target.value)}
                    />
                  </FormField>
                  <FormField id="contact-city" label="City" optional error={formErrors.city}>
                    <Input
                      id="contact-city"
                      className="h-11 text-xs"
                      value={form.city}
                      maxLength={120}
                      onChange={(event) => updateForm('city', event.target.value)}
                    />
                  </FormField>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span id="contact-tags-label" className="text-xs font-semibold text-ink">
                      Tags
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 text-[11px]"
                      aria-haspopup="dialog"
                      aria-labelledby="contact-tags-label"
                      onClick={() => setTagsOpen(true)}
                    >
                      Edit tags
                    </Button>
                  </div>
                  {detail.tags.length === 0 ? (
                    <p className="text-[11px] text-ink-muted">No tags yet.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-1.5" aria-label="Contact tags">
                      {detail.tags.map((tag) => (
                        <li
                          key={tag}
                          className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {updateError !== null ? (
                  <Alert variant="error" title="Profile could not be saved">
                    {updateError}
                  </Alert>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 text-[11px]"
                  loading={updateMutation.isPending}
                  disabled={updateMutation.isPending}
                  onClick={handleSave}
                >
                  Save profile
                </Button>
              </section>

              <section className="space-y-2 border-t border-line pt-3.5">
                <h3 className="text-xs font-semibold text-ink">Consent and suppression</h3>
                <p className="text-[11px] text-ink-secondary">
                  Last interaction: {formatDate(detail.last_interaction_at)}. Created:{' '}
                  {formatDate(detail.created_at)}.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {!detail.opt_in ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 text-[11px]"
                      onClick={() => setOptInOpen(true)}
                      disabled={optInMutation.isPending}
                    >
                      Opt in to marketing
                    </Button>
                  ) : null}
                  {detail.is_suppressed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11 text-[11px]"
                      loading={clearSuppressionMutation.isPending}
                      onClick={() => clearSuppressionMutation.mutate()}
                    >
                      Clear suppression
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      className="min-h-11 text-[11px]"
                      onClick={() => {
                        setSuppressionReason('manual');
                        setSuppressionError(null);
                        setSuppressOpen(true);
                      }}
                    >
                      Suppress
                    </Button>
                  )}
                </div>
              </section>

              <section className="space-y-2 border-t border-line pt-3.5">
                <h3 className="text-xs font-semibold text-ink">Attributes</h3>
                {Object.keys(detail.attributes).length === 0 ? (
                  <p className="text-[11px] text-ink-secondary">No imported attributes.</p>
                ) : (
                  <dl className="grid gap-2 text-[11px] sm:grid-cols-2">
                    {Object.entries(detail.attributes).map(([key, value]) => (
                      <div key={key}>
                        <dt className="font-semibold text-ink">{key}</dt>
                        <dd className="break-words text-ink-secondary">{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>

              <section className="space-y-2 border-t border-line pt-3.5">
                <h3 className="text-xs font-semibold text-ink">Recent conversation</h3>
                {detail.recent_thread === null ? (
                  <p className="text-[11px] text-ink-secondary">No conversation yet.</p>
                ) : (
                  <div className="rounded-card border border-line p-2.5 text-[11px] text-ink-secondary">
                    <p className="font-semibold text-ink">
                      {detail.recent_thread.is_open ? 'Window open' : 'Window closed'}
                      {detail.recent_thread.unread_count > 0
                        ? ` - ${detail.recent_thread.unread_count} unread`
                        : ''}
                    </p>
                    <p className="mt-1">
                      {detail.recent_thread.last_message_preview ?? 'No message preview.'}
                    </p>
                    <p className="mt-1.5 text-[10px] text-ink-muted">
                      Last activity: {formatDate(detail.recent_thread.last_activity_at)}
                    </p>
                  </div>
                )}
              </section>

              <section className="space-y-2 border-t border-line pt-3.5">
                <h3 className="text-xs font-semibold text-ink">Campaign history</h3>
                {detail.campaign_history.length === 0 ? (
                  <p className="text-[11px] text-ink-secondary">
                    This contact has no campaign sends.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {detail.campaign_history.map((recipient) => (
                      <li
                        key={recipient.recipient_id}
                        className="flex flex-wrap items-center justify-between gap-1.5 rounded-control border border-line px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-semibold capitalize text-ink">
                          {recipient.status}
                        </span>
                        <span className="text-ink-secondary">
                          {recipient.replied ? 'Replied' : 'No reply'} -{' '}
                          {formatDate(recipient.status_at ?? recipient.sent_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>

        {detail === undefined ? null : (
          <ContactTagsDialog
            open={tagsOpen}
            contactId={detail.contact_id}
            contactName={detail.full_name ?? detail.phone_e164}
            value={detail.tags}
            onClose={() => setTagsOpen(false)}
          />
        )}
      </div>

      <ConfirmDialog
        open={optInOpen}
        title="Record marketing opt-in?"
        description="Only continue when this person agreed to receive marketing messages."
        confirmLabel="Opt in"
        loading={optInMutation.isPending}
        onConfirm={() => optInMutation.mutate()}
        onCancel={() => setOptInOpen(false)}
      >
        <p>
          This clears any STOP suppression and records the consent source as manual. It does not
          send a message.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={suppressOpen}
        title="Suppress this contact?"
        description="Suppressed contacts are excluded from campaign audiences."
        confirmLabel="Suppress"
        tone="danger"
        loading={suppressMutation.isPending}
        onConfirm={() => suppressMutation.mutate(suppressionReason)}
        onCancel={() => {
          setSuppressOpen(false);
          setSuppressionError(null);
        }}
      >
        <FormField id="suppression-reason" label="Reason">
          <Select
            id="suppression-reason"
            value={suppressionReason}
            onChange={(event) => setSuppressionReason(event.target.value as SuppressionReason)}
          >
            {suppressionReasons.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </Select>
        </FormField>
        {suppressionError !== null ? <Alert variant="error">{suppressionError}</Alert> : null}
      </ConfirmDialog>
    </div>
  );
}

export function ContactTag({
  children,
  color,
}: {
  children: ReactNode;
  color?: WhatsappTagColor | null;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${tagChipClasses(
        color,
      )}`}
    >
      <span
        aria-hidden="true"
        className={`inline-block size-2 rounded-full ${tagDotClasses(color)}`}
      />
      {children}
    </span>
  );
}
