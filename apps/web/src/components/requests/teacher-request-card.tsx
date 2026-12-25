import type { TeacherRequest } from '@rbm/contracts';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  Clock,
  GraduationCap,
  IndianRupee,
  MapPin,
} from 'lucide-react';
import Link from 'next/link';

import { RequestExpiry } from '@/components/requests/request-expiry';
import { RequestStatusBadge } from '@/components/requests/request-status-badge';
import { ShortCode } from '@/components/requests/short-code';
import { Card, CardContent } from '@/components/ui/card';
import {
  formatClockTime,
  formatIstDate,
  formatIstDateTime,
  formatSalaryRange,
  interviewModeLabel,
} from '@/lib/requests';

const pillClass =
  'inline-flex max-w-full items-center gap-1.5 rounded-control border border-line/80 bg-surface/80 px-3 py-2 text-sm font-semibold text-ink shadow-sm';
const chipClass =
  'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold';
const viewRequestBaseClass =
  'inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-control px-5 text-sm font-semibold sm:w-auto';
const primaryViewRequestClass = 'bg-accent text-accent-contrast shadow-sm hover:bg-accent-hover';
const secondaryViewRequestClass =
  'border border-line-strong bg-surface text-primary shadow-sm hover:bg-subtle';

export type TeacherRequestCardVariant = 'inbox' | 'response' | 'closed';

export function TeacherRequestCard({
  request,
  onExpired,
  variant = 'inbox',
  headingLevel = 2,
  eyebrow,
}: {
  request: TeacherRequest;
  onExpired: () => void;
  variant?: TeacherRequestCardVariant;
  headingLevel?: 2 | 3;
  eyebrow?: string;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const isInbox = variant === 'inbox';
  const respondedAt = formatIstDateTime(request.responded_at);
  const closedAtRaw =
    request.status === 'rejected' ? request.rejection.rejected_at : request.expires_at;
  const closedAt = formatIstDateTime(closedAtRaw);
  const showInterviewCue =
    variant === 'response' &&
    request.status === 'interview_scheduled' &&
    request.interview !== null;

  return (
    <Card>
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-3">
          <RequestStatusBadge
            status={request.status}
            audience="teacher"
            reasonSource={request.rejection.reason_source}
          />
          {isInbox && request.status === 'sent' && request.expires_at !== null ? (
            <RequestExpiry
              expiresAt={request.expires_at}
              onExpired={onExpired}
              className="rounded-full border border-line/70 bg-surface/70 px-3 py-1.5"
            />
          ) : null}
          {isInbox && request.status === 'sent' && request.expires_at === null ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/70 px-3 py-1.5 text-xs font-medium text-ink-secondary">
              <Clock aria-hidden="true" className="size-3.5 shrink-0" />
              No reply deadline
            </span>
          ) : null}
          {variant === 'response' && respondedAt !== null ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/70 px-3 py-1.5 text-xs font-medium text-ink-secondary">
              <Clock aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                Responded{' '}
                <time dateTime={request.responded_at ?? undefined}>{respondedAt} IST</time>
              </span>
            </span>
          ) : null}
          {variant === 'closed' && closedAt !== null ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/70 px-3 py-1.5 text-xs font-medium text-ink-secondary">
              <Clock aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                Closed <time dateTime={closedAtRaw ?? undefined}>{closedAt} IST</time>
              </span>
            </span>
          ) : null}
        </div>

        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary"
              >
                <BookOpen className="size-5" />
              </span>
              <div className="min-w-0">
                {eyebrow !== undefined ? (
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
                    {eyebrow}
                  </p>
                ) : null}
                <Heading className="break-words font-serif text-xl font-semibold leading-tight text-ink">
                  {request.requirement.title ?? 'Untitled requirement'}
                </Heading>
              </div>
            </div>

            <span className={pillClass}>
              <IndianRupee aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
              <span className="break-words">
                {formatSalaryRange(request.requirement.salary_min, request.requirement.salary_max)}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className={`${chipClass} bg-primary-soft text-primary`}>
              <GraduationCap aria-hidden="true" className="size-3.5 shrink-0" />
              {request.requirement.class.name}
            </span>
            <span className={`${chipClass} bg-success-soft text-success`}>
              <BookMarked aria-hidden="true" className="size-3.5 shrink-0" />
              {request.requirement.subject.name}
            </span>
            <span className={`${chipClass} bg-accent-soft text-accent-text`}>
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              {request.requirement.district.name}
            </span>
          </div>

          {showInterviewCue && request.interview !== null ? (
            <div className="flex items-start gap-2 rounded-control border border-line/70 bg-warning-soft/60 px-3 py-2 text-sm text-ink">
              <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              <p className="min-w-0 break-words">
                <span className="font-semibold">
                  Interview {formatIstDate(request.interview.date) ?? request.interview.date} at{' '}
                  {formatClockTime(request.interview.time) ?? request.interview.time}
                </span>
                {request.interview.mode !== null
                  ? ` · ${interviewModeLabel(request.interview.mode)}`
                  : ''}
                . Open the request to accept or decline.
              </p>
            </div>
          ) : null}

          {variant === 'closed' && request.status === 'expired' ? (
            <p className="text-sm leading-6 text-ink-secondary">
              The reply window closed before you answered.
            </p>
          ) : null}
          {variant === 'closed' &&
          request.status === 'rejected' &&
          request.rejection.reason !== null &&
          request.rejection.reason.trim() !== '' ? (
            <p className="break-words text-sm leading-6 text-ink-secondary">
              <span className="font-semibold text-ink">Reason:</span> {request.rejection.reason}
            </p>
          ) : null}
        </div>

        <div
          className={`flex flex-col gap-3 border-t border-line/70 pt-4 sm:flex-row sm:items-center ${
            isInbox ? '' : 'sm:justify-end'
          }`}
        >
          {isInbox ? (
            <ShortCode code={request.short_code} className="w-full sm:min-w-0 sm:flex-1" />
          ) : null}
          <Link
            className={`${viewRequestBaseClass} ${
              isInbox ? primaryViewRequestClass : secondaryViewRequestClass
            }`}
            href={`/teacher/requests/${request.id}`}
          >
            View request
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
