'use client';

import Link from 'next/link';
import { CheckCircle2, Circle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
import { TeacherStatusBanner } from '@/components/teacher/teacher-status-banner';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { roleLabel } from '@/lib/routes';

const titles = {
  teacher: 'Teacher dashboard',
  school: 'School dashboard',
  admin: 'Admin dashboard',
} as const;

const intros = {
  teacher:
    'Complete your profile, documents and commission agreement, then submit it for admin review.',
  school:
    'Complete your school profile, get verified and post requirements for the roles you need.',
  admin:
    'Review teacher and school submissions, keep requirements healthy and oversee the hiring pipeline.',
} as const;

const linkClass =
  'inline-flex min-h-11 items-center text-sm font-semibold text-primary underline';

function Stat({
  label,
  value,
  href,
}: {
  label: string;
  value: number | undefined;
  href?: string;
}) {
  return (
    <div className="rounded-control bg-subtle p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 font-serif text-3xl font-semibold text-primary">
        {value === undefined ? '—' : value}
      </p>
      {href !== undefined ? (
        <Link className={`${linkClass} mt-2`} href={href}>
          Open
        </Link>
      ) : null}
    </div>
  );
}

export function RoleHome({ role }: { role: 'teacher' | 'school' | 'admin' }) {
  const { user } = useAuth();
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.me.get,
    enabled: role !== 'admin' && user !== null,
  });
  const teacher = role === 'teacher' ? meQuery.data?.teacher : undefined;
  const school = role === 'school' ? meQuery.data?.school : undefined;
  const openCountQuery = useQuery({
    queryKey: ['requirements', 'count', 'open'],
    queryFn: () => api.requirements.list({ status: 'open', page: 1, limit: 1 }),
    enabled: role === 'school' && school !== undefined,
  });
  const draftCountQuery = useQuery({
    queryKey: ['requirements', 'count', 'draft'],
    queryFn: () => api.requirements.list({ status: 'draft', page: 1, limit: 1 }),
    enabled: role === 'school' && school !== undefined,
  });
  const pendingTeachersQuery = useQuery({
    queryKey: ['admin', 'teachers', 'pending', 'count'],
    queryFn: () => api.admin.teachers.list({ approval_status: 'pending', page: 1, limit: 1 }),
    enabled: role === 'admin' && user !== null,
  });
  const pendingSchoolsQuery = useQuery({
    queryKey: ['admin', 'schools', 'pending', 'count'],
    queryFn: () => api.admin.schools.list({ approval_status: 'pending', page: 1, limit: 1 }),
    enabled: role === 'admin' && user !== null,
  });
  const openRequirementsQuery = useQuery({
    queryKey: ['admin', 'requirements', 'open', 'count'],
    queryFn: () => api.requirements.list({ status: 'open', page: 1, limit: 1 }),
    enabled: role === 'admin' && user !== null,
  });

  if (user === null) {
    return null;
  }

  const openCount = openCountQuery.data?.pagination.total;
  const draftCount = draftCountQuery.data?.pagination.total;

  let nextHref: string | null = null;
  let nextLabel = '';

  if (teacher !== undefined) {
    if (teacher.is_banned || teacher.account_status === 'suspended') {
      nextHref = null;
    } else if (teacher.approval_status === 'rejected') {
      nextHref = '/onboarding/teacher/review#review-corrections';
      nextLabel = 'Review corrections';
    } else if (teacher.approval_status === 'pending') {
      nextHref = '/onboarding/teacher/review';
      nextLabel = 'View submitted profile';
    } else if (teacher.approval_status === 'approved') {
      nextHref = '/onboarding/teacher/review';
      nextLabel = 'Review your profile';
    } else if (!user.profile_completed) {
      nextHref = '/onboarding/teacher';
      nextLabel = 'Continue onboarding';
    } else {
      nextHref = '/onboarding/teacher/review';
      nextLabel = 'Review and submit';
    }
  } else if (school !== undefined) {
    if (school.is_active === false) {
      nextHref = null;
    } else if (school.onboarding_version === 2 && school.approval_status === 'approved') {
      nextHref =
        draftCount !== undefined && draftCount > 0
          ? '/school/requirements'
          : '/school/requirements/new';
      nextLabel =
        draftCount !== undefined && draftCount > 0 ? 'Publish a draft' : 'Post a requirement';
    } else if (school.onboarding_version === 2 && school.approval_status === 'pending') {
      nextHref = '/school/requirements/new';
      nextLabel = 'Prepare a draft requirement';
    } else if (school.approval_status === 'rejected') {
      nextHref = '/school/profile';
      nextLabel = 'Fix profile and resubmit';
    } else if (!school.profile_completed) {
      nextHref = school.onboarding_version === 1 ? '/school/profile' : '/onboarding/school';
      nextLabel = school.onboarding_version === 1 ? 'Open school profile' : 'Continue onboarding';
    } else if (
      school.onboarding_version === 2 &&
      !(school.contact_phone_verified && school.contact_email_verified)
    ) {
      nextHref = '/onboarding/school/contact';
      nextLabel = 'Verify contact';
    } else if (school.onboarding_version === 2) {
      nextHref = '/onboarding/school/review';
      nextLabel = 'Review and submit';
    } else {
      nextHref = '/school/requirements/new';
      nextLabel = 'Post a requirement';
    }
  }

  const checks = [
    { label: 'Email verified', done: user.email_verified },
    { label: 'WhatsApp verified', done: user.whatsapp_verified },
    { label: 'Profile completed', done: user.profile_completed },
  ];

  const teacherAction =
    teacher !== undefined && teacher.approval_status !== 'rejected' && nextHref !== null
      ? { href: nextHref, label: nextLabel }
      : undefined;
  const schoolAction =
    school !== undefined && nextHref !== null ? { href: nextHref, label: nextLabel } : undefined;
  const adminCountsError =
    pendingTeachersQuery.isError || pendingSchoolsQuery.isError || openRequirementsQuery.isError;

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            {roleLabel(role)} account
          </p>
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            {titles[role]}
          </h1>
          <p className="max-w-2xl text-base leading-7 text-ink-secondary">{intros[role]}</p>
        </header>

        {teacher !== undefined ? (
          <TeacherStatusBanner teacher={teacher} action={teacherAction} />
        ) : null}
        {school !== undefined ? (
          <SchoolStatusBanner school={school} action={schoolAction} />
        ) : null}

        {role === 'admin' ? (
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-ink">Operations</h2>
              <p className="text-sm text-ink-secondary">
                Jump into the queues that need attention.
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              {adminCountsError ? (
                <Alert variant="error" title="Could not load some counts">
                  Refresh the page and try again.
                </Alert>
              ) : null}
              <dl className="grid gap-4 sm:grid-cols-3">
                <Stat
                  label="Pending teachers"
                  value={pendingTeachersQuery.data?.pagination.total}
                  href="/admin/teachers"
                />
                <Stat
                  label="Pending schools"
                  value={pendingSchoolsQuery.data?.pagination.total}
                  href="/admin/schools"
                />
                <Stat
                  label="Open requirements"
                  value={openRequirementsQuery.data?.pagination.total}
                  href="/admin/requirements"
                />
              </dl>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <Link className={linkClass} href="/admin/masters">
                  Masters
                </Link>
                <Link className={linkClass} href="/admin/onboarding/funnel">
                  Onboarding funnel
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className={school !== undefined ? 'grid gap-6 lg:grid-cols-[1.4fr_1fr]' : ''}>
            <Card>
              <CardHeader>
                <h2 className="text-lg font-semibold text-ink">Account status</h2>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-line">
                  {checks.map((check) => (
                    <li key={check.label} className="flex items-center justify-between gap-4 py-3">
                      <span className="flex items-center gap-3 text-sm text-ink">
                        {check.done ? (
                          <CheckCircle2 aria-hidden="true" className="size-5 text-success" />
                        ) : (
                          <Circle aria-hidden="true" className="size-5 text-ink-muted" />
                        )}
                        {check.label}
                      </span>
                      <span className="text-sm font-semibold text-ink-secondary">
                        {check.done ? 'Done' : 'Pending'}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                  {role === 'teacher' && !user.whatsapp_verified ? (
                    <Link className={linkClass} href="/onboarding/teacher/mobile">
                      Verify your mobile on WhatsApp
                    </Link>
                  ) : null}
                  {role === 'teacher' && !user.profile_completed ? (
                    <Link className={linkClass} href="/onboarding/teacher">
                      Continue onboarding
                    </Link>
                  ) : null}
                  {role === 'school' ? (
                    <>
                      {user.profile_completed ? null : (
                        <Link className={linkClass} href="/onboarding/school">
                          Continue onboarding
                        </Link>
                      )}
                      <Link className={linkClass} href="/school/profile">
                        School profile
                      </Link>
                      <Link className={linkClass} href="/school/requirements">
                        Requirements
                      </Link>
                    </>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {school !== undefined ? (
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold text-ink">At a glance</h2>
                  <p className="text-sm text-ink-secondary">Your requirement activity.</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <dl className="grid grid-cols-2 gap-3">
                    <div className="rounded-control bg-subtle p-3">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Published
                      </dt>
                      <dd className="text-2xl font-semibold text-ink">
                        {openCount === undefined ? '—' : openCount}
                      </dd>
                    </div>
                    <div className="rounded-control bg-subtle p-3">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Drafts
                      </dt>
                      <dd className="text-2xl font-semibold text-ink">
                        {draftCount === undefined ? '—' : draftCount}
                      </dd>
                    </div>
                  </dl>
                  {school.is_active === false ? null : (
                    <Link
                      className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover"
                      href="/school/requirements/new"
                    >
                      Post a requirement
                    </Link>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
