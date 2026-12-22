import type { AdminRequestCard } from '@rbm/contracts';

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
  onExpired,
}: {
  card: AdminRequestCard;
  onExpired: () => void;
}) {
  const createdAt = formatIstDateTime(card.created_at);
  const rejectedAt = formatIstDateTime(card.rejected_at);
  const joinedOn = formatIstDate(card.joined_on);
  const interviewDate = formatIstDate(card.interview?.date);
  const interviewTime = formatClockTime(card.interview?.time);

  return (
    <article className="rounded-card border border-line bg-surface p-3 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold text-ink">{card.teacher.full_name}</h3>
          <p className="break-words text-xs text-ink-muted">
            {card.teacher.teacher_code} · {contactLine(card.teacher.email, card.teacher.mobile)}
          </p>
        </div>
        <span
          className="shrink-0 text-xs text-ink-muted"
          title={createdAt !== null ? `Created ${createdAt} IST` : undefined}
        >
          {formatAge(card.created_at)}
        </span>
      </div>

      <RequestStatusBadge status={card.status} className="mt-2" />

      <div className="mt-2 space-y-1">
        <p className="break-words text-sm font-medium text-ink">
          {card.requirement.title ?? 'Untitled requirement'}
        </p>
        <p className="break-words text-xs text-ink-secondary">
          {card.requirement.class.name} · {card.requirement.subject.name}
        </p>
        <p className="break-words text-xs text-ink-secondary">
          {card.requirement.district.name} ·{' '}
          {formatSalaryRange(card.requirement.salary_min, card.requirement.salary_max)}
        </p>
        <p className="break-words text-xs text-ink-secondary">
          {card.school?.name ?? 'School unavailable'}
        </p>
      </div>

      {card.status === 'sent' && card.expires_at !== null ? (
        <RequestExpiry expiresAt={card.expires_at} onExpired={onExpired} className="mt-2" />
      ) : null}

      <ShortCode code={card.short_code} className="mt-2" />

      {card.interview !== null ? (
        <p className="mt-2 border-t border-line pt-2 text-xs leading-5 text-ink-secondary">
          Interview: {interviewDate ?? card.interview.date} at{' '}
          {interviewTime ?? card.interview.time} · {interviewModeLabel(card.interview.mode)} ·{' '}
          {interviewStatusLabel(card.interview.status)}
        </p>
      ) : null}

      {card.status === 'rejected' ? (
        <p className="mt-2 border-t border-line pt-2 text-xs leading-5 text-ink-secondary">
          Reason: {card.reason ?? 'Not specified'} ({reasonSourceLabel(card.reason_source)})
          {rejectedAt !== null ? ` · ${rejectedAt} IST` : ''}
        </p>
      ) : null}

      {card.joined_on !== null ? (
        <p className="mt-2 border-t border-line pt-2 text-xs leading-5 text-ink-secondary">
          Joined: {joinedOn ?? card.joined_on}
        </p>
      ) : null}

      {card.salary_confirmed || card.salary_amount !== null ? (
        <p className="mt-1 text-xs leading-5 text-ink-secondary">
          Salary: {card.salary_confirmed ? 'Confirmed' : 'Not confirmed'}
          {card.salary_amount !== null
            ? ` · ${formatSalaryRange(card.salary_amount, card.salary_amount)}`
            : ''}
        </p>
      ) : null}
    </article>
  );
}
