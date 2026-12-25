'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Send } from 'lucide-react';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ApiError, api, fieldErrors } from '@/lib/api-client';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function ChecklistItem({ done, label }: { done: boolean; label: string }) {
  return (
    <li
      className={
        done
          ? 'flex items-center gap-3 rounded-control border border-success/20 bg-success-soft/45 px-3 py-2.5 text-sm'
          : 'flex items-center gap-3 rounded-control border border-line bg-canvas/35 px-3 py-2.5 text-sm'
      }
    >
      {done ? (
        <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-success" />
      ) : (
        <Circle aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
      )}
      <span className={done ? 'text-ink' : 'text-ink-secondary'}>
        <span className="sr-only">{done ? 'Complete: ' : 'Not complete: '}</span>
        {label}
      </span>
    </li>
  );
}

export function SchoolSubmitPanel({ school }: { school: SchoolSummary }) {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const verifiedFlow = school.onboarding_version === 2;
  const blocked = school.is_active === false;

  const complete = useMutation({
    mutationFn: () => api.me.school.complete(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });

  const checks: { label: string; done: boolean }[] = [
    { label: 'School name', done: school.name.trim().length > 0 },
    {
      label: 'Contact person',
      done: (school.contact_person ?? '').trim().length > 0,
    },
    { label: 'Phone saved', done: (school.phone ?? '').trim().length > 0 },
    { label: 'Email saved', done: (school.email ?? '').trim().length > 0 },
    { label: 'Address', done: (school.address ?? '').trim().length > 0 },
    { label: 'District', done: school.district_id !== null },
    { label: 'School type', done: school.school_type_id !== null },
    { label: 'Board', done: school.board_id !== null },
  ];

  if (verifiedFlow) {
    checks.push({
      label: 'Contact phone verified',
      done: school.contact_phone_verified,
    });
    checks.push({
      label: 'Contact email verified',
      done: school.contact_email_verified,
    });
  }

  const doneCount = checks.filter((check) => check.done).length;
  const ready = doneCount === checks.length;
  const canSubmit =
    !blocked &&
    ready &&
    school.approval_status !== 'approved' &&
    !(school.approval_status === 'pending' && school.submitted_at !== null);

  const errors = complete.error instanceof ApiError ? fieldErrors(complete.error) : {};

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-ink">Review and submit</h2>
            <p className="text-sm text-ink-secondary">
              {verifiedFlow
                ? 'The admin team reviews the profile before publishing and sourcing unlock. Documents are optional.'
                : 'Completing the profile moves it to the admin verification queue.'}
            </p>
          </div>
          <span className="inline-flex shrink-0 whitespace-nowrap rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-xs font-semibold text-ink-secondary">
            {doneCount} of {checks.length} ready
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {blocked ? (
          <Alert variant="warning" title="Submission is paused">
            A blocked school cannot submit for verification. Contact the admin team.
          </Alert>
        ) : null}

        {school.approval_status === 'pending' && school.submitted_at !== null ? (
          <Alert variant="info" title="Submitted for review">
            Sent {dateFormatter.format(new Date(school.submitted_at))}. The admin team reviews the
            profile before publishing unlocks.
          </Alert>
        ) : null}

        {school.approval_status === 'approved' && !school.verification_required ? (
          <Alert variant="success" title="Approved">
            Publishing is unlocked. If you change a critical detail or a document later, the profile
            returns to review until an admin approves the update.
          </Alert>
        ) : null}

        {complete.isError ? (
          <Alert variant="error" title="Could not submit the profile">
            <p>
              {complete.error instanceof Error
                ? complete.error.message
                : 'Check the checklist and try again.'}
            </p>
            {Object.entries(errors).length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {Object.entries(errors).map(([field, issue]) => (
                  <li key={field}>
                    {field.replaceAll('_', ' ')}: {issue}
                  </li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        <ul className="grid gap-3 sm:grid-cols-2">
          {checks.map((check) => (
            <ChecklistItem key={check.label} done={check.done} label={check.label} />
          ))}
        </ul>

        <p className="text-sm text-ink-secondary">
          Documents are optional. Add them above if the admin team asked for evidence.
        </p>

        <div className="flex flex-col gap-3 rounded-card border border-line bg-canvas/35 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            {ready ? (
              <p className="text-sm font-semibold text-success">
                All required checks are complete.
              </p>
            ) : (
              <p className="text-sm font-semibold text-ink">
                {checks.length - doneCount} required{' '}
                {checks.length - doneCount === 1 ? 'check remains' : 'checks remain'}.
              </p>
            )}
            <p className="text-sm text-ink-secondary">
              {ready
                ? 'Review the checklist once more before submitting.'
                : 'Finish the unchecked items above to enable submission.'}
            </p>
          </div>

          <Button
            type="button"
            loading={complete.isPending}
            disabled={!canSubmit}
            className="min-h-11 w-full shrink-0 sm:w-auto"
            leadingIcon={<Send aria-hidden="true" className="size-4" />}
            onClick={() => setConfirmOpen(true)}
          >
            {verifiedFlow ? 'Submit for verification' : 'Complete profile'}
          </Button>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        title={verifiedFlow ? 'Submit school for verification?' : 'Complete the school profile?'}
        description={
          verifiedFlow
            ? 'The admin team will review this profile. Publishing stays locked until it is approved.'
            : 'This moves the profile to the admin verification queue.'
        }
        confirmLabel={verifiedFlow ? 'Submit for verification' : 'Complete profile'}
        cancelLabel="Keep editing"
        onConfirm={() => {
          setConfirmOpen(false);
          complete.mutate();
        }}
        onCancel={() => setConfirmOpen(false)}
      >
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">School</dt>
            <dd className="font-semibold text-ink">{school.name}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Contact person
            </dt>
            <dd className="font-semibold text-ink">{school.contact_person ?? 'Not set'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Phone</dt>
            <dd className="break-words text-ink">{school.phone ?? 'Not set'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Email</dt>
            <dd className="break-all text-ink">{school.email ?? 'Not set'}</dd>
          </div>
        </dl>
        <p>
          Documents are optional and can be added later. After submission the school can use the
          dashboard and prepare private draft requirements; publishing unlocks only after approval.
        </p>
      </ConfirmDialog>
    </Card>
  );
}
