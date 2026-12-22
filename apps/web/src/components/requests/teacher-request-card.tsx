import type { TeacherRequest } from '@rbm/contracts';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { RequestExpiry } from '@/components/requests/request-expiry';
import { RequestStatusBadge } from '@/components/requests/request-status-badge';
import { ShortCode } from '@/components/requests/short-code';
import { Card, CardContent } from '@/components/ui/card';
import { formatIstDateTime, formatSalaryRange } from '@/lib/requests';

const viewRequestClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover';

export function TeacherRequestCard({
  request,
  onExpired,
  showRespondedAt = false,
}: {
  request: TeacherRequest;
  onExpired: () => void;
  showRespondedAt?: boolean;
}) {
  const respondedAt = formatIstDateTime(request.responded_at);

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <RequestStatusBadge
            status={request.status}
            audience="teacher"
            reasonSource={request.rejection.reason_source}
          />
          {request.status === 'sent' && request.expires_at !== null ? (
            <RequestExpiry expiresAt={request.expires_at} onExpired={onExpired} />
          ) : request.status === 'sent' ? (
            <span className="text-xs font-medium text-ink-secondary">No reply deadline</span>
          ) : null}
        </div>

        <div className="space-y-1">
          <h2 className="break-words font-serif text-xl font-semibold text-ink">
            {request.requirement.title ?? 'Untitled requirement'}
          </h2>
          <p className="text-sm text-ink-secondary">
            {request.requirement.class.name} · {request.requirement.subject.name}
          </p>
          <p className="text-sm text-ink-secondary">{request.requirement.district.name}</p>
          <p className="text-sm font-medium text-ink">
            {formatSalaryRange(request.requirement.salary_min, request.requirement.salary_max)}
          </p>
        </div>

        {showRespondedAt && respondedAt !== null ? (
          <p className="text-xs text-ink-secondary">Responded {respondedAt} IST</p>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Short code
            </p>
            <ShortCode code={request.short_code} />
          </div>
        </div>

        <div>
          <Link className={viewRequestClass} href={`/teacher/requests/${request.id}`}>
            View request
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
