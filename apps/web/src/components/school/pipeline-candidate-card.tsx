import type { PipelineCard } from '@rbm/contracts';
import { ArrowRight, CalendarDays, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

import { CandidateAvatar } from '@/components/school/candidate-avatar';
import { SchoolCandidateStatusBadge } from '@/components/school/school-candidate-status-badge';
import { Card } from '@/components/ui/card';
import { interviewModeLabel, interviewStatusLabel } from '@/lib/requests';
import {
  formatExpectedSalary,
  formatExperienceMonths,
  formatInterviewWhen,
  formatReferenceList,
} from '@/lib/school-pipeline';

export function PipelineCandidateCard({
  card,
  requirementId,
}: {
  card: PipelineCard;
  requirementId: string;
}) {
  const teacher = card.teacher;
  const headingId = `pipeline-candidate-${card.id}-name`;
  const interviewWhen = formatInterviewWhen(card.interview);
  const subjects = formatReferenceList(teacher.subjects, 'Not added');
  const classes = formatReferenceList(teacher.classes, 'Not added');

  return (
    <Card className="h-full overflow-hidden">
      <article aria-labelledby={headingId} className="flex h-full flex-col">
        <div className="flex items-start gap-4 p-5 pb-4">
          <CandidateAvatar fullName={teacher.full_name} photoUrl={teacher.photo_url} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 id={headingId} className="break-words text-lg font-semibold text-ink">
                  {teacher.full_name}
                </h2>
                <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  Verified teacher
                </span>
              </div>
              <SchoolCandidateStatusBadge
                status={card.status}
                interviewStatus={card.interview.status}
              />
            </div>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Subjects
                </dt>
                <dd className="mt-0.5 break-words text-ink-secondary">{subjects}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Classes
                </dt>
                <dd className="mt-0.5 break-words text-ink-secondary">{classes}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Experience
                </dt>
                <dd className="mt-0.5 text-ink-secondary">
                  {formatExperienceMonths(teacher.experience_months)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Expected salary
                </dt>
                <dd className="mt-0.5 break-words text-ink-secondary tabular-nums">
                  {formatExpectedSalary(teacher)}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {interviewWhen !== null ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line/80 bg-canvas/45 px-5 py-3 text-sm text-ink-secondary">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-primary" />
            <span className="font-medium text-ink">Interview</span>
            <span className="tabular-nums">{interviewWhen}</span>
            <span aria-hidden="true">·</span>
            <span>{interviewModeLabel(card.interview.mode)}</span>
            <span aria-hidden="true">·</span>
            <span>{interviewStatusLabel(card.interview.status)}</span>
          </div>
        ) : null}

        <div className="mt-auto flex border-t border-line p-4">
          <Link
            aria-label={`Open candidate: ${teacher.full_name}`}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm transition-colors hover:bg-accent-hover sm:ml-auto sm:w-auto"
            href={`/school/requirements/${requirementId}/candidates/${card.id}`}
          >
            Open candidate
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </article>
    </Card>
  );
}
