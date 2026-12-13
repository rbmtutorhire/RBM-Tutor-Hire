'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { CheckCircle2, Circle, Clock } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useOnboardingSaveExit } from '@/components/onboarding/save-exit';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { REVIEW_SLA_HOURS } from '@/lib/schools';

export function SubmittedState({ school }: { school: SchoolSummary }) {
  const router = useRouter();
  const pending = school.approval_status === 'pending';
  const approved = school.approval_status === 'approved';
  const rejected = school.approval_status === 'rejected';
  const submittedLabel =
    school.submitted_at === null
      ? null
      : new Intl.DateTimeFormat('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(school.submitted_at));

  useOnboardingSaveExit(async () => {
    router.push('/school');
  });

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
          School onboarding
        </p>
        <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
          {approved ? 'Your school is verified' : 'Verification status'}
        </h1>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          {pending
            ? 'The profile is with the admin team. You can prepare draft requirements in the meantime.'
            : approved
              ? 'Publishing and sourcing are unlocked. Keep the profile current so future reviews stay quick.'
              : 'The admin team asked for corrections before approval. Update the profile and submit it again.'}
        </p>
      </header>

      <SchoolStatusBanner school={school} />

      <Card>
        <CardContent className="space-y-4">
          {rejected && school.rejection_reason !== null ? (
            <Alert variant="warning" title="Admin note">
              {school.rejection_reason}
            </Alert>
          ) : null}

          <ol className="space-y-3 text-sm text-ink-secondary">
            <li className="flex items-start gap-3">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
              <span>
                <span className="font-semibold text-ink">Profile submitted</span>
                {submittedLabel === null ? null : (
                  <span className="block text-xs text-ink-muted">Sent {submittedLabel}</span>
                )}
              </span>
            </li>
            <li className="flex items-start gap-3">
              {pending ? (
                <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
              )}
              <span>
                <span className="font-semibold text-ink">
                  {pending ? 'Admin review in progress' : 'Admin review completed'}
                </span>
                <span className="block text-xs text-ink-muted">
                  {pending
                    ? `Most profiles are reviewed within ${REVIEW_SLA_HOURS} hours.`
                    : rejected
                      ? 'Corrections were requested.'
                      : 'The profile was approved.'}
                </span>
              </span>
            </li>
            <li className="flex items-start gap-3">
              {approved ? (
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-muted" />
              )}
              <span>
                <span className="font-semibold text-ink">
                  {approved ? 'Publishing unlocked' : 'Publishing locked'}
                </span>
                <span className="block text-xs text-ink-muted">
                  {approved
                    ? 'Post or publish requirements now.'
                    : 'Publishing unlocks after approval.'}
                </span>
              </span>
            </li>
          </ol>

          <div className="flex flex-wrap gap-3">
            {rejected ? (
              <Link
                className="inline-flex min-h-11 w-full items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover sm:w-auto"
                href="/school/profile"
              >
                Fix profile and resubmit
              </Link>
            ) : (
              <Link
                className="inline-flex min-h-11 w-full items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover sm:w-auto"
                href="/school/requirements"
              >
                {approved ? 'Manage requirements' : 'View draft requirements'}
              </Link>
            )}
            {approved ? (
              <Link
                className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle sm:w-auto"
                href="/school/requirements/new"
              >
                Post a requirement
              </Link>
            ) : null}
            <Link
              className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle sm:w-auto"
              href="/school/profile"
            >
              View profile
            </Link>
            <Link
              className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle sm:w-auto"
              href="/school"
            >
              Dashboard
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
