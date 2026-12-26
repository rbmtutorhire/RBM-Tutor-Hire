import type { AdminRequestCard } from '@rbm/contracts';
import { Eye } from 'lucide-react';

import { RequestExpiry } from '@/components/requests/request-expiry';
import { RequestStatusBadge } from '@/components/requests/request-status-badge';
import { ShortCode } from '@/components/requests/short-code';
import {
  contactLine,
  formatAge,
  formatClockTime,
  formatIstDate,
  formatIstDateTime,
  formatSalaryRange,
  interviewModeLabel,
  interviewStatusLabel,
} from '@/lib/requests';

function reasonSourceLabel(source: AdminRequestCard['reason_source']): string {
  if (source === 'teacher') return 'Teacher';
  if (source === 'school') return 'School';
  if (source === 'admin') return 'Admin';
  return 'Unknown';
}

export function AdminRequestCardView({
  card,
  onOpen,
  onSend,
  sending = false,
}: {
  card: AdminRequestCard;
  onOpen: () => void;
  onSend?: () => void;
  sending?: boolean;
}) {
  const createdAt = formatIstDateTime(card.created_at);

  return (
    <article className="rounded-card border border-line bg-surface p-3 shadow-card transition-colors hover:border-primary/30">
      <div className="flex items-start justify-between gap-2">
        <h3 className="break-words text-sm font-semibold text-ink">
          {card.teacher.full_name}
        </h3>
        <span
          className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted"
          title={createdAt !== null ? `Created ${createdAt} IST` : undefined}
        >
          {formatAge(card.created_at)}
        </span>
      </div>
      <p className="mt-0.5 break-words text-xs text-ink-muted">{card.teacher.teacher_code}</p>

      <div className="mt-2 rounded-control bg-subtle/60 px-2.5 py-2">
        <p className="break-words text-sm font-medium text-ink">
          {card.requirement.title ?? 'Untitled requirement'}
        </p>
        <p className="mt-0.5 break-words text-xs text-ink-secondary">
          {card.requirement.class.name} · {card.requirement.subject.name}
        </p>
        <p className="mt-0.5 break-words text-xs text-ink-muted">
          {card.requirement.district.name}
          {card.school?.name ? ` · ${card.school.name}` : ''}
        </p>
      </div>

      {card.status === 'sourced' && onSend !== undefined ? (
        <button
          type="button"
          disabled={sending}
          onClick={onSend}
          className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-ink-inverse transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {sending ? 'Sending...' : 'Send request'}
        </button>
      ) : null}
      <button
        type="button"
        onClick={onOpen}
        className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Eye aria-hidden="true" className="size-3.5" />
        View details
      </button>
    </article>
  );
}

export function AdminRequestCardDetails({ card }: { card: AdminRequestCard }) {
  const createdAt = formatIstDateTime(card.created_at);
  const rejectedAt = formatIstDateTime(card.rejected_at);
  const joinedOn = formatIstDate(card.joined_on);
  const interviewDate = formatIstDate(card.interview?.date);
  const interviewTime = formatClockTime(card.interview?.time);

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <RequestStatusBadge status={card.status} />
        {createdAt !== null ? (
          <span className="text-xs text-ink-muted">Created {createdAt} IST</span>
        ) : null}
      </div>

      <section className="space-y-2 rounded-control border border-line bg-subtle/40 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
          Teacher
        </h3>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold text-ink">Mobile</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {card.teacher.mobile ?? 'No mobile'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink">Email</dt>
            <dd className="break-words text-sm text-ink-secondary">{card.teacher.email}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-ink">Contact</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {contactLine(card.teacher.email, card.teacher.mobile)}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2 rounded-control border border-line bg-subtle/40 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
          Requirement
        </h3>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-ink">Title</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {card.requirement.title ?? 'Untitled requirement'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink">Class and subject</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {card.requirement.class.name} · {card.requirement.subject.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink">District</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {card.requirement.district.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink">Salary range</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {formatSalaryRange(card.requirement.salary_min, card.requirement.salary_max)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-ink">School</dt>
            <dd className="break-words text-sm text-ink-secondary">
              {card.school?.name ?? 'School unavailable'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2 rounded-control border border-line bg-subtle/40 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
          Request
        </h3>
        <ShortCode code={card.short_code} />
        {card.status === 'sent' && card.expires_at !== null ? (
          <RequestExpiry expiresAt={card.expires_at} onExpired={() => undefined} />
        ) : null}
        {card.interview !== null ? (
          <p className="text-xs leading-5 text-ink-secondary">
            Interview: {interviewDate ?? card.interview.date} at{' '}
            {interviewTime ?? card.interview.time} · {interviewModeLabel(card.interview.mode)} ·{' '}
            {interviewStatusLabel(card.interview.status)}
          </p>
        ) : null}
        {card.status === 'rejected' ? (
          <p className="text-xs leading-5 text-ink-secondary">
            Reason: {card.reason ?? 'Not specified'} ({reasonSourceLabel(card.reason_source)})
            {rejectedAt !== null ? ` · ${rejectedAt} IST` : ''}
          </p>
        ) : null}
        {card.joined_on !== null ? (
          <p className="text-xs leading-5 text-ink-secondary">
            Joined: {joinedOn ?? card.joined_on}
          </p>
        ) : null}
        {card.salary_confirmed || card.salary_amount !== null ? (
          <p className="text-xs leading-5 text-ink-secondary">
            Salary: {card.salary_confirmed ? 'Confirmed' : 'Not confirmed'}
            {card.salary_amount !== null
              ? ` · ${formatSalaryRange(card.salary_amount, card.salary_amount)}`
              : ''}
          </p>
        ) : null}
      </section>
    </div>
  );
}
