'use client';

import type {
  PipelineCard,
  SchoolDocument,
  SchoolSummary,
  SchoolVerificationHistory,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Eye, FileText, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import {
  RejectDialog,
  schoolRejectConsequences,
  schoolRejectTemplates,
} from '@/components/admin/reject-dialog';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';
import { requirementDate, salaryLabel } from '@/lib/requirements';
import { REVIEW_SLA_HOURS, isReviewOverdue, reviewAgeLabel } from '@/lib/schools';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function approvalTone(status: SchoolSummary['approval_status']): string {
  if (status === 'approved') {
    return 'bg-success-soft text-success';
  }

  if (status === 'pending') {
    return 'bg-accent-soft text-accent-text';
  }

  if (status === 'rejected') {
    return 'bg-danger-soft text-danger';
  }

  return 'bg-subtle text-ink-secondary';
}

const schoolDocumentTypeLabels: Record<SchoolDocument['document_type'], string> = {
  registration_certificate: 'Registration certificate',
  board_recognition: 'Board recognition',
  address_proof: 'Address proof',
  signatory_id: 'Signatory ID',
};

const verificationStatusLabels: Record<SchoolVerificationHistory['new_status'], string> = {
  draft: 'Draft',
  pending: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
};

function SchoolDocumentRow({ document }: { document: SchoolDocument }) {
  const preview = useMutation({
    mutationFn: () => api.admin.schools.previewDocument(document.id),
    onSuccess: (data) => {
      window.open(data.preview_url, '_blank', 'noopener,noreferrer');
    },
  });

  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold text-ink">
              {schoolDocumentTypeLabels[document.document_type]}
            </p>
            <p className="break-all text-sm text-ink-secondary">{document.original_filename}</p>
            <p className="text-xs text-ink-muted">
              {Math.max(1, Math.round(document.size_bytes / 1024))} KB &middot;{' '}
              {dateFormatter.format(new Date(document.uploaded_at))}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={
              document.is_current
                ? 'rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success'
                : 'rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary'
            }
          >
            {document.is_current ? 'Current' : 'Superseded'}
          </span>
          <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
            {document.verification_status.replace('_', ' ')}
          </span>
        </div>
      </div>
      {preview.isError ? (
        <Alert variant="error" title="Could not open the document">
          {preview.error instanceof Error ? preview.error.message : 'Try again.'}
        </Alert>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        loading={preview.isPending}
        leadingIcon={<Eye aria-hidden="true" className="size-4" />}
        onClick={() => preview.mutate()}
      >
        Preview
      </Button>
    </li>
  );
}

function BacklogCard({ card }: { card: PipelineCard }) {
  const { formatDistrict } = useLocationNames();

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">{card.teacher.full_name}</p>
            <p className="text-xs text-ink-muted">
              {card.teacher.subjects.map((subject) => subject.name).join(', ') || 'No subjects'} ·{' '}
              {card.teacher.classes.map((item) => item.name).join(', ') || 'No classes'}
            </p>
          </div>
          <span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary">
            {card.status.replaceAll('_', ' ')}
          </span>
        </div>
        <p className="text-sm text-ink-secondary">
          {card.teacher.districts
            .map((district) => formatDistrict(district.id, district.name))
            .join('; ') || 'No districts'}{' '}
          · {card.teacher.experience_months} months · INR {card.teacher.expected_salary}
        </p>
        {card.interview.date === null ? (
          <p className="text-sm text-ink-muted">No interview scheduled.</p>
        ) : (
          <p className="text-sm text-ink-secondary">
            Interview {card.interview.date} {card.interview.time ?? ''}{' '}
            {card.interview.mode === null ? '' : `(${card.interview.mode})`} ·{' '}
            {card.interview.status ?? 'scheduled'}
          </p>
        )}
        {card.messages.length === 0 ? null : (
          <p className="text-sm text-ink-muted">{card.messages.length} message(s) in the thread.</p>
        )}
      </CardContent>
    </Card>
  );
}

function PendingQueueNav({ schoolId, submittedAt }: { schoolId: string; submittedAt: string }) {
  const queueQuery = useQuery({
    queryKey: ['admin', 'schools', 'pending-queue'],
    queryFn: () => api.admin.schools.list({ approval_status: 'pending', page: 1, limit: 100 }),
  });

  const items = queueQuery.data?.items ?? [];
  const index = items.findIndex((item) => item.school_id === schoolId);
  const previous = index > 0 ? items[index - 1] : undefined;
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : undefined;
  const total = queueQuery.data?.pagination.total;
  const overdue = isReviewOverdue(submittedAt);

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink">
              Pending queue
              {index >= 0 && total !== undefined ? ` · ${index + 1} of ${total}` : ''}
            </p>
            <p
              className={
                overdue ? 'text-sm font-semibold text-danger' : 'text-sm text-ink-secondary'
              }
            >
              Waiting {reviewAgeLabel(submittedAt) ?? '—'} · {REVIEW_SLA_HOURS}h target
              {overdue ? ' · overdue' : ''}
            </p>
          </div>
          <Link
            className="text-sm font-semibold text-primary underline"
            href="/admin/schools?approval=pending"
          >
            Back to queue
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {previous === undefined ? (
            <span className="inline-flex h-10 items-center rounded-control bg-disabled-bg px-4 text-sm font-semibold text-disabled-text">
              Previous
            </span>
          ) : (
            <Link
              aria-label={`Previous pending school: ${previous.name}`}
              className="inline-flex h-10 max-w-full items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
              href={`/admin/schools/${previous.school_id}`}
            >
              <span className="truncate">Previous: {previous.name}</span>
            </Link>
          )}
          {next === undefined ? (
            <span className="inline-flex h-10 items-center rounded-control bg-disabled-bg px-4 text-sm font-semibold text-disabled-text">
              Next
            </span>
          ) : (
            <Link
              aria-label={`Next pending school: ${next.name}`}
              className="inline-flex h-10 max-w-full items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
              href={`/admin/schools/${next.school_id}`}
            >
              <span className="truncate">Next: {next.name}</span>
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function AdminSchoolDetailContent() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const snackbar = useSnackbar();

  const schoolQuery = useQuery({
    queryKey: ['admin', 'schools', params.id],
    queryFn: () => api.admin.schools.get(params.id),
  });
  const { stateNameById, formatDistrict } = useLocationNames();

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'schools'] });
  }

  const approveMutation = useMutation({
    mutationFn: () => api.admin.schools.verify(params.id, { approval_status: 'approved' }),
    onSuccess: async () => {
      snackbar.success('School approved', 'It can now receive candidates.');
      setRejectOpen(false);
      await refresh();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (reason: string) =>
      api.admin.schools.verify(params.id, { approval_status: 'rejected', reason }),
    onSuccess: async () => {
      snackbar.warning(
        'School rejected',
        'It cannot publish requirements until verification is approved.',
      );
      setRejectOpen(false);
      setRejectReason('');
      await refresh();
    },
  });

  const blockMutation = useMutation({
    mutationFn: (reason: string) => api.admin.schools.block(params.id, { reason }),
    onSuccess: async () => {
      snackbar.warning('School blocked', 'Reads stay open; writes are refused.');
      setBlockOpen(false);
      setBlockReason('');
      await refresh();
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => api.admin.schools.unblock(params.id),
    onSuccess: async () => {
      snackbar.success('School unblocked', 'Verification is unchanged.');
      await refresh();
    },
  });

  if (schoolQuery.isLoading) {
    return <PageLoader label="Loading school" />;
  }

  if (schoolQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the school">
        It may have been removed. Return to{' '}
        <Link className="underline" href="/admin/schools">
          the school list
        </Link>
        .
      </Alert>
    );
  }

  const detail = schoolQuery.data;

  if (detail === undefined) {
    return (
      <Alert variant="error" title="School not found">
        Return to the school list and pick another record.
      </Alert>
    );
  }

  const { school, requirements, backlog, documents, verification_history } = detail;
  const canReview = school.approval_status === 'pending' && school.submitted_at !== null;
  const districtName =
    school.district_id === null ? 'Not set' : formatDistrict(school.district_id);

  const actionError =
    approveMutation.error ?? rejectMutation.error ?? blockMutation.error ?? unblockMutation.error;

  return (
    <div className={canReview ? 'space-y-8 pb-24 lg:pb-0' : 'space-y-8'}>
      <header className="space-y-3">
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
          href="/admin/schools"
        >
          Back to schools
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            {school.name}
          </h1>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${approvalTone(school.approval_status)}`}
          >
            {school.approval_status}
          </span>
          <span
            className={
              school.is_active
                ? 'rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success'
                : 'rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger'
            }
          >
            {school.is_active ? 'Active' : 'Blocked'}
          </span>
        </div>
        <p className="text-base text-ink-secondary">
          {school.school_code} · {districtName} · {school.board ?? 'Board not set'}
        </p>
      </header>

      {canReview && school.submitted_at !== null ? (
        <PendingQueueNav schoolId={school.school_id} submittedAt={school.submitted_at} />
      ) : null}

      {actionError !== null ? (
        <Alert variant="error" title="Action failed">
          {actionError instanceof Error ? actionError.message : 'Try again.'}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">School detail</h2>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-ink">Contact person</dt>
                <dd className="text-ink-secondary">{school.contact_person ?? 'Not set'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Phone</dt>
                <dd className="text-ink-secondary">
                  {school.phone ?? 'Not set'}
                  <span
                    className={
                      school.contact_phone_verified
                        ? 'ml-2 text-xs font-semibold text-success'
                        : 'ml-2 text-xs font-semibold text-warning'
                    }
                  >
                    {school.contact_phone_verified ? 'Verified' : 'Not verified'}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">School email</dt>
                <dd className="break-all text-ink-secondary">
                  {school.email ?? 'Not set'}
                  <span
                    className={
                      school.contact_email_verified
                        ? 'ml-2 text-xs font-semibold text-success'
                        : 'ml-2 text-xs font-semibold text-warning'
                    }
                  >
                    {school.contact_email_verified ? 'Verified' : 'Not verified'}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Website</dt>
                <dd className="text-ink-secondary">{school.website ?? 'Not set'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-semibold text-ink">Address</dt>
                <dd className="text-ink-secondary">
                  {school.address ?? 'Not set'}
                  {school.pincode === null ? '' : ` · ${school.pincode}`}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">School type</dt>
                <dd className="text-ink-secondary">{school.school_type ?? 'Not set'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Established</dt>
                <dd className="text-ink-secondary">
                  {school.established_year > 0 ? school.established_year : 'Not set'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Profile</dt>
                <dd className="text-ink-secondary">
                  {school.profile_completed ? 'Completed' : 'Incomplete'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Onboarding flow</dt>
                <dd className="text-ink-secondary">
                  {school.onboarding_version === 2 ? 'Verified contacts + approval' : 'Original'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Submitted</dt>
                <dd className="text-ink-secondary">
                  {school.submitted_at === null
                    ? 'Not submitted'
                    : dateFormatter.format(new Date(school.submitted_at))}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Review age</dt>
                <dd
                  className={
                    isReviewOverdue(school.submitted_at)
                      ? 'font-semibold text-danger'
                      : 'text-ink-secondary'
                  }
                >
                  {reviewAgeLabel(school.submitted_at) ?? 'Not waiting'}
                  {isReviewOverdue(school.submitted_at) ? ' · overdue' : ''}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-semibold text-ink">Rejection reason</dt>
                <dd className="text-ink-secondary">{school.rejection_reason ?? 'None'}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Blocked reason</dt>
                <dd className="text-ink-secondary">
                  {school.block_reason ?? 'Not blocked'}
                  {school.blocked_at === null
                    ? ''
                    : ` · ${dateFormatter.format(new Date(school.blocked_at))}`}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Verification</h2>
              <p className="text-sm text-ink-secondary">
                Approval controls whether candidates can be sent. It never blocks the school.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {canReview ? null : (
                <Alert variant="info" title="Review unavailable">
                  {school.approval_status === 'approved'
                    ? 'This school is approved. A critical profile or document change returns it to review.'
                    : school.approval_status === 'rejected'
                      ? 'This school was rejected and is waiting to resubmit the corrected profile.'
                      : 'The school has not submitted its profile yet. Review opens when it does.'}
                </Alert>
              )}

              <div className="hidden flex-wrap gap-3 lg:flex">
                <Button
                  type="button"
                  loading={approveMutation.isPending}
                  disabled={!canReview}
                  leadingIcon={<CheckCircle2 aria-hidden="true" className="size-4" />}
                  onClick={() => approveMutation.mutate()}
                >
                  Approve school
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={!canReview}
                  onClick={() => setRejectOpen(true)}
                >
                  Reject verification
                </Button>
              </div>

              <RejectDialog
                open={rejectOpen}
                targetLabel="school"
                name={school.name}
                reason={rejectReason}
                onReasonChange={setRejectReason}
                onConfirm={() => rejectMutation.mutate(rejectReason.trim())}
                onCancel={() => {
                  setRejectOpen(false);
                  setRejectReason('');
                }}
                templates={schoolRejectTemplates}
                consequences={schoolRejectConsequences}
                loading={rejectMutation.isPending}
                error={rejectMutation.error instanceof Error ? rejectMutation.error.message : null}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Access</h2>
              <p className="text-sm text-ink-secondary">
                Blocking stops school writes. Reads stay open. Unblocking does not approve.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {school.is_active ? (
                blockOpen ? (
                  <div className="space-y-3 rounded-control border border-line p-3">
                    <label
                      className="block text-sm font-semibold text-ink"
                      htmlFor="school-block-reason"
                    >
                      Block reason
                    </label>
                    <Textarea
                      id="school-block-reason"
                      rows={3}
                      value={blockReason}
                      onChange={(event) => setBlockReason(event.target.value)}
                      placeholder="Why is this school being blocked?"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="danger"
                        loading={blockMutation.isPending}
                        disabled={blockReason.trim().length === 0}
                        onClick={() => blockMutation.mutate(blockReason.trim())}
                      >
                        Confirm block
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setBlockOpen(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    leadingIcon={<ShieldAlert aria-hidden="true" className="size-4" />}
                    onClick={() => setBlockOpen(true)}
                  >
                    Block school
                  </Button>
                )
              ) : (
                <Button
                  type="button"
                  loading={unblockMutation.isPending}
                  onClick={() => unblockMutation.mutate()}
                >
                  Unblock school
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Documents</h2>
            <p className="text-sm text-ink-secondary">
              {documents.length === 0
                ? 'No documents uploaded. Documents are optional.'
                : `${documents.length} document(s). Current and superseded rows are shown; preview only.`}
            </p>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <p className="text-sm text-ink-secondary">Nothing to preview yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {documents.map((document) => (
                  <SchoolDocumentRow key={document.id} document={document} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <details className="group rounded-card border border-line bg-surface shadow-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 p-6 text-lg font-semibold text-ink">
            <span>Verification history</span>
            <span className="flex items-center gap-2 text-sm font-normal text-ink-secondary">
              {verification_history.length}
              <ChevronDown
                aria-hidden="true"
                className="size-5 transition-transform group-open:rotate-180"
              />
            </span>
          </summary>
          <div className="space-y-4 border-t border-line p-6">
            <p className="text-sm text-ink-secondary">
              Submissions, approvals, rejections and re-reviews, newest first.
            </p>
            {verification_history.length === 0 ? (
              <p className="text-sm text-ink-secondary">No verification actions yet.</p>
            ) : (
              <ol className="space-y-4">
                {verification_history.map((entry) => (
                  <li key={entry.id} className="border-l-2 border-line pl-4">
                    <p className="text-sm font-semibold text-ink">
                      {entry.previous_status === null
                        ? 'Created'
                        : verificationStatusLabels[entry.previous_status]}{' '}
                      &rarr; {verificationStatusLabels[entry.new_status]}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {dateFormatter.format(new Date(entry.created_at))}
                      {entry.admin_id === null ? ' • School' : ' • Admin'}
                    </p>
                    {entry.remarks === null ? null : (
                      <p className="mt-1 text-sm text-ink-secondary">{entry.remarks}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </details>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Requirements</h2>
          <p className="text-sm text-ink-secondary">
            {requirements.length} requirement(s). Admin can edit open and on-hold requirements.
          </p>
        </CardHeader>
        <CardContent>
          {requirements.length === 0 ? (
            <p className="text-sm text-ink-secondary">This school has not posted a requirement.</p>
          ) : (
            <ul className="divide-y divide-line">
              {requirements.map((requirement) => (
                <li
                  key={requirement.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <Link
                      className="font-semibold text-primary underline"
                      href={`/admin/requirements/${requirement.id}/edit`}
                    >
                      {requirement.title ?? 'Untitled requirement'}
                    </Link>
                    <p className="text-sm text-ink-secondary">
                      {requirement.subject.name} · {requirement.class.name} ·{' '}
                      {formatDistrictState(
                        requirement.district.name,
                        stateNameById.get(requirement.district.state_id),
                      )}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {requirement.number_of_teachers} seat(s) ·{' '}
                      {salaryLabel(requirement.salary_min, requirement.salary_max)} ·{' '}
                      {requirement.source_count} request(s) sent ·{' '}
                      {requirementDate(requirement.created_at)}
                    </p>
                  </div>
                  <RequirementStatusBadge status={requirement.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-ink">Active backlog</h2>
        {backlog.length === 0 ? (
          <Alert variant="info" title="No active pipeline">
            Candidates appear here once the admin sends them to this school.
          </Alert>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {backlog.map((card) => (
              <BacklogCard key={card.id} card={card} />
            ))}
          </div>
        )}
      </section>

      {canReview ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface p-3 shadow-raised lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink">Pending review</p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                loading={approveMutation.isPending}
                onClick={() => approveMutation.mutate()}
              >
                Approve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setRejectOpen(true)}
              >
                Reject
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function AdminSchoolDetailPage() {
  return (
    <RoleGuard role="admin">
      <AppShell>
        <AdminSchoolDetailContent />
      </AppShell>
    </RoleGuard>
  );
}
