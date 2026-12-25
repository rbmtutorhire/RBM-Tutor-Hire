'use client';

import type { TeacherDocument, TeacherStrike } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import {
  RejectDialog,
  teacherRejectConsequences,
  teacherRejectTemplates,
} from '@/components/admin/reject-dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { DocumentPreviewDialog } from '@/components/ui/document-preview-dialog';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { Textarea } from '@/components/ui/textarea';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const strikeTypes = [
  { value: 'no_show', label: 'No show' },
  { value: 'direct_to_school', label: 'Direct to school' },
  { value: 'fake_documents', label: 'Fake documents' },
  { value: 'left_within_30_days', label: 'Left within 30 days' },
] as const;

function approvalTone(status: string): string {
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

function StrikeList({ strikes }: { strikes: TeacherStrike[] }) {
  if (strikes.length === 0) {
    return <p className="text-sm text-ink-secondary">No strikes recorded.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {strikes.map((strike) => (
        <li key={strike.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
          <p className="text-sm font-semibold text-ink">
            {strike.strike_type ?? 'Strike'} · {dateFormatter.format(new Date(strike.created_at))}
          </p>
          <p className="text-sm text-ink-secondary">{strike.reason ?? 'No reason recorded.'}</p>
        </li>
      ))}
    </ul>
  );
}

function AdminTeacherDetailContent() {
  const params = useParams<{ id: string }>();
  const teacherId = params.id;
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const { stateNameById } = useLocationNames();
  const { user: currentUser } = useAuth();
  const admin = currentUser?.role === 'admin' ? currentUser.admin : undefined;
  const canManageTeachers = adminHasPermission(admin, 'teachers');
  const backHref = canManageTeachers ? '/admin/teachers' : '/admin/teachers?view=pending';
  const [rejectingOpen, setRejectingOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [strikeType, setStrikeType] = useState<string>('no_show');
  const [strikeReason, setStrikeReason] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<TeacherDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['admin', 'teacher', teacherId],
    queryFn: () => api.admin.teachers.get(teacherId),
  });

  async function refresh(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'teacher', teacherId] });
    await queryClient.invalidateQueries({ queryKey: ['admin', 'teachers'] });
  }

  const approveMutation = useMutation({
    mutationFn: () => api.admin.teachers.approve(teacherId),
    onSuccess: async (teacher) => {
      snackbar.success('Teacher approved', `${teacher.full_name} can now be requested.`);
      await refresh();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (reason: string) => api.admin.teachers.reject(teacherId, { reason }),
    onSuccess: async (teacher) => {
      snackbar.warning('Teacher rejected', `${teacher.full_name} was asked for corrections.`);
      setRejectingOpen(false);
      setRejectReason('');
      await refresh();
    },
  });

  const previewMutation = useMutation({
    mutationFn: (documentId: string) => api.admin.teachers.previewDocument(teacherId, documentId),
    onSuccess: (result) => {
      setPreviewUrl(result.preview_url);
      setPreviewError(null);
    },
    onError: (error) => {
      setPreviewUrl(null);
      setPreviewError(error instanceof Error ? error.message : 'The preview could not be opened.');
    },
  });

  function openPreview(document: TeacherDocument): void {
    setPreviewOpen(true);
    setPreviewDocument(document);
    setPreviewUrl(null);
    setPreviewError(null);
    previewMutation.mutate(document.id);
  }

  function closePreview(): void {
    setPreviewOpen(false);
    setPreviewDocument(null);
    setPreviewUrl(null);
    setPreviewError(null);
  }

  const strikeMutation = useMutation({
    mutationFn: () =>
      api.admin.teachers.strike(teacherId, {
        strike_type: strikeType as
          'no_show' | 'direct_to_school' | 'fake_documents' | 'left_within_30_days',
        reason: strikeReason.trim(),
      }),
    onSuccess: async (result) => {
      const description = `Strike ${result.strike_count}/3 recorded.${result.auto_banned ? ' The teacher was banned.' : ''}`;

      if (result.auto_banned) {
        snackbar.warning('Teacher banned', description);
      } else {
        snackbar.success('Strike recorded', description);
      }

      setStrikeReason('');
      await refresh();
    },
  });

  if (detailQuery.isLoading) {
    return <PageLoader label="Loading teacher" />;
  }

  if (detailQuery.isError || detailQuery.data === undefined) {
    return (
      <Alert variant="error" title="Could not load this teacher">
        <Link className="underline" href={backHref}>
          Back to teachers
        </Link>
      </Alert>
    );
  }

  const { teacher, documents, strikes, verification_history, user } = detailQuery.data;
  const classNameById = new Map(teacher.classes.map((item) => [item.id, item.name]));
  const subjectNameById = new Map(teacher.subjects.map((item) => [item.id, item.name]));
  const subjectsByClass = new Map<string, string[]>();

  for (const pair of teacher.class_subjects) {
    const names = subjectsByClass.get(pair.class_id) ?? [];
    const name = subjectNameById.get(pair.subject_id);

    if (name !== undefined) {
      names.push(name);
    }

    subjectsByClass.set(pair.class_id, names);
  }

  const actionError =
    approveMutation.error ?? rejectMutation.error ?? strikeMutation.error ?? null;

  return (
    <AppShell>
      <div
        className={
          teacher.approval_status === 'pending' ? 'space-y-8 pb-24 lg:pb-0' : 'space-y-8'
        }
      >
        <Link
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline"
          href={backHref}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to teachers
        </Link>

        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
              {teacher.full_name}
            </h1>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${approvalTone(teacher.approval_status)}`}
            >
              {teacher.approval_status}
            </span>
            <span className="rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-ink-secondary">
              {teacher.account_status}
            </span>
          </div>
          <p className="text-sm text-ink-secondary">
            {teacher.teacher_code} · {teacher.experience_months} months experience · INR{' '}
            {teacher.expected_salary} expected
          </p>
        </header>

        {actionError !== null ? (
          <Alert variant="error" title="Action failed">
            {actionError instanceof Error ? actionError.message : 'Try again.'}
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Contact and review status</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-ink">Email</dt>
                <dd className="text-ink-secondary">{user?.email ?? teacher.contact.email}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Mobile</dt>
                <dd className="text-ink-secondary">
                  {teacher.contact.mobile ?? 'No mobile'} ·{' '}
                  {user?.whatsapp_verified === true ? 'WhatsApp verified' : 'Not verified'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Submitted for review</dt>
                <dd className="text-ink-secondary">
                  {teacher.submitted_for_review_at === null
                    ? 'Not submitted'
                    : dateFormatter.format(new Date(teacher.submitted_for_review_at))}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-ink">Current step</dt>
                <dd className="text-ink-secondary">{teacher.current_step}</dd>
              </div>
            </dl>
            {teacher.approval_status === 'rejected' ? (
              <Alert variant="warning" title="Rejection reason">
                {teacher.rejection_reason ?? 'No reason recorded.'}
              </Alert>
            ) : null}
            <div>
              <h3 className="text-sm font-semibold text-ink">Review checklist</h3>
              <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  {
                    label: 'Photo',
                    done: documents.some(
                      (document) => document.document_type === 'photo' && document.is_current,
                    ),
                  },
                  {
                    label: 'Qualification certificate',
                    done: documents.some(
                      (document) =>
                        document.document_type === 'qualification_certificate' &&
                        document.is_current,
                    ),
                  },
                  {
                    label: 'Resume',
                    done: documents.some(
                      (document) => document.document_type === 'resume' && document.is_current,
                    ),
                  },
                  {
                    label: 'Base fields',
                    done:
                      teacher.gender !== null &&
                      teacher.date_of_birth !== null &&
                      teacher.marital_status !== null &&
                      teacher.english_level !== null &&
                      teacher.expected_salary > 0 &&
                      teacher.salary_type !== null,
                  },
                  { label: 'At least one qualification', done: teacher.qualifications.length > 0 },
                  { label: 'Mobile verified', done: user?.whatsapp_verified === true },
                  {
                    label: 'Agreement accepted before submit',
                    done: teacher.submitted_for_review_at !== null,
                  },
                ].map((item) => (
                  <li key={item.label} className="flex items-center gap-2">
                    {item.done ? (
                      <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
                    ) : (
                      <XCircle aria-hidden="true" className="size-4 text-danger" />
                    )}
                    <span className={item.done ? 'text-ink' : 'text-ink-secondary'}>
                      {item.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>

        {teacher.approval_status === 'pending' ? (
          <>
            <Card className="hidden lg:block">
              <CardHeader>
                <h2 className="text-lg font-semibold text-ink">Approval decision</h2>
                <p className="text-sm text-ink-secondary">
                  Approving makes this teacher requestable. Rejecting sends corrections back.
                </p>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  loading={approveMutation.isPending}
                  leadingIcon={<CheckCircle2 aria-hidden="true" className="size-4" />}
                  onClick={() => approveMutation.mutate()}
                >
                  Approve teacher
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  leadingIcon={<XCircle aria-hidden="true" className="size-4" />}
                  onClick={() => setRejectingOpen(true)}
                >
                  Reject with reason
                </Button>
              </CardContent>
            </Card>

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
                    onClick={() => setRejectingOpen(true)}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            </div>

            <RejectDialog
              open={rejectingOpen}
              targetLabel="teacher"
              name={teacher.full_name}
              reason={rejectReason}
              onReasonChange={setRejectReason}
              onConfirm={() => rejectMutation.mutate(rejectReason.trim())}
              onCancel={() => {
                setRejectingOpen(false);
                setRejectReason('');
              }}
              templates={teacherRejectTemplates}
              consequences={teacherRejectConsequences}
              loading={rejectMutation.isPending}
              error={rejectMutation.error instanceof Error ? rejectMutation.error.message : null}
            />
          </>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Profile</h2>
            </CardHeader>
            <CardContent className="space-y-5">
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-ink">Subjects by class</dt>
                  <dd className="text-ink-secondary">
                    {subjectsByClass.size === 0 ? (
                      'None'
                    ) : (
                      <ul className="space-y-1">
                        {[...subjectsByClass.entries()].map(([classId, subjectNames]) => (
                          <li key={classId}>
                            <span className="font-medium text-ink">
                              {classNameById.get(classId) ?? 'Unknown class'}
                            </span>
                            {' — '}
                            {subjectNames.join(', ')}
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-ink">Commute districts</dt>
                  <dd className="text-ink-secondary">
                    {teacher.districts
                      .map((district) =>
                        formatDistrictState(district.name, stateNameById.get(district.state_id)),
                      )
                      .join('; ') || 'None'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="font-semibold text-ink">Home address</dt>
                  <dd className="whitespace-pre-wrap text-ink-secondary">
                    {teacher.address ?? 'Not recorded'}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">Home PIN</dt>
                  <dd className="text-ink-secondary">{teacher.home_pincode ?? 'Not recorded'}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">English level</dt>
                  <dd className="text-ink-secondary">{teacher.english_level ?? 'Not specified'}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">Conveyance</dt>
                  <dd className="text-ink-secondary">{teacher.has_conveyance ? 'Yes' : 'No'}</dd>
                </div>
                {teacher.about !== null ? (
                  <div className="sm:col-span-2">
                    <dt className="font-semibold text-ink">About</dt>
                    <dd className="whitespace-pre-wrap text-ink-secondary">{teacher.about}</dd>
                  </div>
                ) : null}
              </dl>

              <div>
                <h3 className="text-sm font-semibold text-ink">Qualifications</h3>
                {teacher.qualifications.length === 0 ? (
                  <p className="mt-2 text-sm text-ink-secondary">None recorded.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-line">
                    {teacher.qualifications.map((qualification) => (
                      <li key={qualification.id} className="py-2 text-sm">
                        <p className="font-semibold text-ink">{qualification.name}</p>
                        <p className="text-ink-secondary">
                          {qualification.institute_name ?? 'Institute not recorded'} ·{' '}
                          {qualification.passing_year}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <h2 className="text-lg font-semibold text-ink">Documents</h2>
                <p className="text-sm text-ink-secondary">
                  Short-lived preview only; no download link.
                </p>
              </CardHeader>
              <CardContent>
                {documents.length === 0 ? (
                  <p className="text-sm text-ink-secondary">No documents uploaded.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {documents.map((document) => (
                      <li key={document.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-ink">
                              {document.document_type}
                              {document.is_current ? ' · current' : ' · superseded'}
                            </p>
                            <p className="text-xs text-ink-secondary">
                              {document.original_filename} · {document.verification_status} ·{' '}
                              {dateFormatter.format(new Date(document.uploaded_at))}
                            </p>
                          </div>
                          {document.is_current ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              leadingIcon={<Eye aria-hidden="true" className="size-4" />}
                              loading={
                                previewMutation.isPending &&
                                previewMutation.variables === document.id
                              }
                              onClick={() => openPreview(document)}
                            >
                              Preview
                            </Button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <DocumentPreviewDialog
              open={previewOpen}
              title={previewDocument?.original_filename ?? 'Document preview'}
              mimeType={previewDocument?.mime_type ?? null}
              previewUrl={previewUrl}
              loading={previewMutation.isPending}
              error={previewError}
              onClose={closePreview}
            />

            {canManageTeachers ? (
              <Card>
                <CardHeader>
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-ink">
                    <ShieldAlert aria-hidden="true" className="size-5" />
                    Strikes
                  </h2>
                  <p className="text-sm text-ink-secondary">{teacher.strike_count} of 3 recorded.</p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <StrikeList strikes={strikes} />
                  <div className="space-y-3 rounded-control border border-line p-3">
                    <label className="block text-sm font-semibold text-ink" htmlFor="strike-type">
                      Strike type
                    </label>
                    <Select
                      id="strike-type"
                      value={strikeType}
                      onChange={(event) => setStrikeType(event.target.value)}
                    >
                      {strikeTypes.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </Select>
                    <label className="block text-sm font-semibold text-ink" htmlFor="strike-reason">
                      Reason
                    </label>
                    <Textarea
                      id="strike-reason"
                      rows={3}
                      value={strikeReason}
                      onChange={(event) => setStrikeReason(event.target.value)}
                      placeholder="Specific reason for this strike."
                    />
                    <Button
                      type="button"
                      variant="danger"
                      loading={strikeMutation.isPending}
                      disabled={strikeReason.trim().length === 0}
                      onClick={() => strikeMutation.mutate()}
                    >
                      Record strike
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>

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
          <div className="border-t border-line p-6">
            {verification_history.length === 0 ? (
              <p className="text-sm text-ink-secondary">No verification history recorded.</p>
            ) : (
              <ul className="divide-y divide-line">
                {verification_history.map((entry) => (
                  <li key={entry.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                    <p className="text-sm font-semibold text-ink">
                      {entry.previous_status ?? 'None'} → {entry.new_status ?? 'Note'}
                    </p>
                    <p className="text-sm text-ink-secondary">{entry.remarks ?? 'No remarks.'}</p>
                    <p className="text-xs text-ink-muted">
                      {dateFormatter.format(new Date(entry.created_at))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      </div>
    </AppShell>
  );
}

export default function AdminTeacherDetailPage() {
  return (
    <RoleGuard role="admin">
      <AdminTeacherDetailContent />
    </RoleGuard>
  );
}
