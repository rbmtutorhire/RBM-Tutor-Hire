'use client';

import type {
  WhatsappContactDetail,
  WhatsappConversation,
  WhatsappInboxNote,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  History,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  StickyNote,
  Tags,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { ContactTagsDialog } from '@/components/whatsapp/contact-tags-dialog';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';
import { cn } from '@/lib/utils';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

function formatDate(value: string | null): string {
  return value === null ? 'Not available' : dateFormatter.format(new Date(value));
}

function formatShortDate(value: string | null): string {
  return value === null ? 'Not available' : shortDateFormatter.format(new Date(value));
}

function contactName(
  conversation: WhatsappConversation,
  contact: WhatsappContactDetail | undefined,
): string {
  return contact?.full_name ?? conversation.full_name ?? conversation.phone_e164;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Check your connection and try again.';
}

function Section({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card border border-line bg-surface p-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <span className="text-ink-muted" aria-hidden="true">
            {icon}
          </span>
          {title}
        </h3>
        {action}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function InboxContactPanel({
  conversation,
  notes,
  windowOpen,
  onManage,
  onViewNotes,
  onClose,
  className,
}: {
  conversation: WhatsappConversation;
  notes: WhatsappInboxNote[];
  windowOpen: boolean;
  onManage: () => void;
  onViewNotes: () => void;
  onClose?: () => void;
  className?: string;
}) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { audiences, refreshAudiences } = useWhatsappAccount();
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [assignAudienceId, setAssignAudienceId] = useState('');
  const tagsOpenRef = useRef(tagsOpen);

  tagsOpenRef.current = tagsOpen;

  useEffect(() => {
    setTagsOpen(false);
    setAssignAudienceId('');
  }, [conversation.contact_id]);

  const contactQuery = useQuery({
    queryKey: whatsappQueryKey('contact', conversation.contact_id),
    queryFn: () => api.admin.whatsapp.contacts.get(conversation.contact_id),
  });
  const assignMutation = useMutation({
    mutationFn: () =>
      api.admin.whatsapp.contacts.update(conversation.contact_id, {
        audience_id: assignAudienceId,
      }),
    onSuccess: async () => {
      const audience = audiences.find((item) => item.audience_id === assignAudienceId);
      success('Contact assigned', `Conversations now belong to ${audience?.name ?? 'the audience'}.`);
      setAssignAudienceId('');
      await Promise.all([
        refreshAudiences(),
        queryClient.invalidateQueries({
          queryKey: ['admin', 'whatsapp', 'contact', conversation.contact_id],
        }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'contacts'] }),
      ]);
    },
  });
  const activeAudiences = audiences.filter((audience) => audience.is_active);

  useEffect(() => {
    if (onClose === undefined) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (tagsOpenRef.current) {
          return;
        }

        event.preventDefault();
        onClose?.();
        return;
      }

      if (event.key !== 'Tab' || panelRef.current === null) {
        return;
      }

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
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
  }, [onClose]);

  const contact = contactQuery.data;
  const name = contactName(conversation, contact);
  const initial = name.slice(0, 1).toUpperCase();
  const recentNotes = notes.slice(0, 3);
  const campaigns = contact?.campaign_history.slice(0, 4) ?? [];

  return (
    <aside
      ref={panelRef}
      role={onClose === undefined ? undefined : 'dialog'}
      aria-modal={onClose === undefined ? undefined : true}
      aria-labelledby={titleId}
      aria-label="Contact details"
      className={cn(
        'flex min-h-0 w-full flex-col overflow-hidden border-line bg-canvas/40 xl:w-[320px] xl:shrink-0 xl:border-l',
        className,
      )}
    >
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-line bg-surface px-3 py-2.5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-[13px] font-semibold text-ink">
            Contact details
          </h2>
          <p className="text-[11px] text-ink-muted">Profile, notes and conversation history</p>
        </div>
        {onClose === undefined ? null : (
          <button
            ref={closeRef}
            type="button"
            aria-label="Close contact details"
            className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto p-2.5">
        {contactQuery.isPending ? (
          <div aria-busy="true" aria-label="Loading contact details" className="space-y-1.5">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="space-y-2 rounded-card border border-line bg-surface p-2.5"
              >
                <div className="h-4 w-2/3 animate-pulse rounded bg-subtle" />
                <div className="h-3 w-full animate-pulse rounded bg-subtle" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-subtle" />
              </div>
            ))}
          </div>
        ) : contactQuery.isError || contact === undefined ? (
          <Alert variant="error" title="Contact details could not be loaded">
            <p>{errorMessage(contactQuery.error)}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 min-h-11 text-[11px]"
              onClick={() => void contactQuery.refetch()}
            >
              Retry
            </Button>
          </Alert>
        ) : (
          <>
            <section className="rounded-card border border-line bg-surface p-2.5">
              <div className="flex items-start gap-2">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold uppercase text-primary">
                  {initial}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{name}</p>
                  <p className="text-[11px] text-ink-muted">{contact.phone_e164}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 min-h-11 w-full text-[11px]"
                onClick={onManage}
              >
                View details
              </Button>

              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                  <dt className="inline-flex items-center gap-1.5 text-ink-muted">
                    <Phone aria-hidden="true" className="size-3" />
                    Phone
                  </dt>
                  <dd className="text-right font-medium text-ink">{contact.phone_e164}</dd>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <dt className="inline-flex items-center gap-1.5 text-ink-muted">
                    <Mail aria-hidden="true" className="size-3" />
                    Email
                  </dt>
                  <dd className="break-all text-right font-medium text-ink">
                    {contact.email ?? 'Not added'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <dt className="inline-flex items-center gap-1.5 text-ink-muted">
                    <MapPin aria-hidden="true" className="size-3" />
                    City
                  </dt>
                  <dd className="text-right font-medium text-ink">{contact.city ?? 'Not added'}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Marketing opt-in</dt>
                  <dd>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        contact.opt_in
                          ? 'bg-success-soft text-success'
                          : 'bg-subtle text-ink-secondary',
                      )}
                    >
                      {contact.opt_in ? 'Yes' : 'No'}
                    </span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Sending</dt>
                  <dd>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        contact.is_suppressed
                          ? 'bg-warning-soft text-warning'
                          : 'bg-success-soft text-success',
                      )}
                    >
                      {contact.is_suppressed ? 'Suppressed' : 'Allowed'}
                    </span>
                  </dd>
                </div>
              </dl>

              {contact.audience_id === null ? (
                <div className="mt-3 space-y-2 rounded-card border border-warning/30 bg-warning-soft p-2.5">
                  <p className="text-[11px] font-semibold text-warning">Unassigned contact</p>
                  <p className="text-[11px] text-ink-secondary">
                    Assign this contact to an audience before sending templates.
                  </p>
                  <label
                    htmlFor={`assign-contact-audience-${conversation.contact_id}`}
                    className="sr-only"
                  >
                    Audience for {name}
                  </label>
                  <Select
                    id={`assign-contact-audience-${conversation.contact_id}`}
                    className="h-11 text-xs"
                    value={assignAudienceId}
                    disabled={assignMutation.isPending || activeAudiences.length === 0}
                    onChange={(event) => setAssignAudienceId(event.target.value)}
                  >
                    <option value="">Choose an audience</option>
                    {activeAudiences.map((audience) => (
                      <option key={audience.audience_id} value={audience.audience_id}>
                        {audience.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 w-full text-[11px]"
                    loading={assignMutation.isPending}
                    disabled={assignMutation.isPending || assignAudienceId === ''}
                    onClick={() => assignMutation.mutate()}
                  >
                    Assign to audience
                  </Button>
                  {assignMutation.isError ? (
                    <p role="alert" className="text-[11px] text-danger">
                      {errorMessage(assignMutation.error)}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <details className="group mt-3 border-t border-line pt-2.5">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-semibold text-ink">
                  Show more
                  <ChevronDown
                    aria-hidden="true"
                    className="size-3.5 text-ink-muted transition-transform group-open:rotate-180"
                  />
                </summary>
                <dl className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-ink-muted">Last interaction</dt>
                    <dd className="text-right text-ink">
                      {formatDate(contact.last_interaction_at)}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-ink-muted">Created</dt>
                    <dd className="text-right text-ink">{formatShortDate(contact.created_at)}</dd>
                  </div>
                  {Object.entries(contact.attributes).length === 0 ? (
                    <p className="text-ink-muted">No imported attributes.</p>
                  ) : (
                    Object.entries(contact.attributes).map(([key, value]) => (
                      <div key={key} className="flex items-start justify-between gap-2">
                        <dt className="break-words text-ink-muted">{key}</dt>
                        <dd className="break-words text-right text-ink">{value}</dd>
                      </div>
                    ))
                  )}
                </dl>
              </details>
            </section>

            <Section
              title="Tags"
              icon={<Tags className="size-3.5" />}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-[11px]"
                  aria-haspopup="dialog"
                  onClick={() => setTagsOpen(true)}
                >
                  Edit
                </Button>
              }
            >
              {contact.tags.length === 0 ? (
                <p className="text-[11px] text-ink-muted">No tags yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {contact.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink-secondary"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </Section>

            <Section
              title="Notes"
              icon={<StickyNote className="size-3.5" />}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 text-[11px]"
                  onClick={onViewNotes}
                >
                  {notes.length === 0 ? 'Add note' : 'View all'}
                </Button>
              }
            >
              {recentNotes.length === 0 ? (
                <p className="text-[11px] text-ink-muted">No notes available.</p>
              ) : (
                <ul className="space-y-1.5">
                  {recentNotes.map((note) => (
                    <li key={note.note_id} className="rounded-control bg-subtle/70 px-2.5 py-1.5">
                      <p className="line-clamp-3 text-[11px] text-ink">{note.body}</p>
                      <p className="mt-0.5 text-[10px] text-ink-secondary">
                        {note.author ?? 'Admin'} · {formatDate(note.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Conversation history" icon={<History className="size-3.5" />}>
              <dl className="space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-muted">Service window</dt>
                  <dd>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        windowOpen
                          ? 'bg-success-soft text-success'
                          : 'bg-subtle text-ink-secondary',
                      )}
                    >
                      {windowOpen ? 'Open' : 'Closed'}
                    </span>
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <dt className="text-ink-muted">Unread</dt>
                  <dd className="font-medium text-ink">{conversation.unread_count}</dd>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <dt className="text-ink-muted">Last activity</dt>
                  <dd className="text-right text-ink">
                    {formatDate(conversation.last_activity_at)}
                  </dd>
                </div>
              </dl>
            </Section>

            <Section title="Campaign history" icon={<Megaphone className="size-3.5" />}>
              {campaigns.length === 0 ? (
                <p className="text-[11px] text-ink-muted">No campaign sends.</p>
              ) : (
                <ul className="space-y-1.5">
                  {campaigns.map((recipient) => (
                    <li
                      key={recipient.recipient_id}
                      className="flex flex-wrap items-center justify-between gap-1.5 rounded-control border border-line px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-semibold capitalize text-ink">{recipient.status}</span>
                      <span className="text-ink-secondary">
                        {recipient.replied ? 'Replied' : 'No reply'} ·{' '}
                        {formatDate(recipient.status_at ?? recipient.sent_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {contact.is_suppressed ? (
              <Alert variant="warning" title="Sending is blocked for this contact">
                <p>
                  Reason: <span className="font-semibold">{contact.suppression_reason}</span>.
                </p>
              </Alert>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 w-full text-[11px]"
              onClick={onManage}
            >
              Manage contact
            </Button>
          </>
        )}
      </div>

      {contact === undefined ? null : (
        <ContactTagsDialog
          open={tagsOpen}
          contactId={contact.contact_id}
          contactName={name}
          value={contact.tags}
          onClose={() => setTagsOpen(false)}
        />
      )}
    </aside>
  );
}
