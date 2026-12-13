import type { TeacherSummary } from '@rbm/contracts';
import Link from 'next/link';

import { Alert } from '@/components/ui/alert';

function approvalCopy(teacher: TeacherSummary): {
  variant: 'info' | 'success' | 'warning' | 'error';
  title: string;
  body: string;
} {
  if (teacher.is_banned || teacher.account_status === 'suspended') {
    return {
      variant: 'error',
      title: teacher.is_banned ? 'Account banned' : 'Account suspended',
      body: teacher.is_banned
        ? 'Your teacher account is banned. Contact the admin team if you believe this is a mistake.'
        : 'Your teacher account is suspended. Contact the admin team to restore access.',
    };
  }

  if (teacher.approval_status === 'approved') {
    return {
      variant: 'success',
      title: 'Profile approved',
      body: 'Schools can find and request you. Keep your documents and availability up to date; changing a critical detail may reopen review.',
    };
  }

  if (teacher.approval_status === 'pending') {
    return {
      variant: 'info',
      title: 'Profile under review',
      body: 'The admin team is reviewing your profile. You can keep editing now, but the profile is not requestable until it is approved.',
    };
  }

  if (teacher.approval_status === 'rejected') {
    return {
      variant: 'warning',
      title: 'Corrections required',
      body: 'The admin team asked for changes before approval. Review the corrections, update the flagged sections and resubmit. You keep access and your progress is saved.',
    };
  }

  return {
    variant: 'info',
    title: 'Profile not submitted',
    body: 'Complete onboarding and submit your profile for admin review. You are not requestable by schools until it is approved.',
  };
}

export function TeacherStatusBanner({
  teacher,
  action,
}: {
  teacher: TeacherSummary;
  action?: { href: string; label: string };
}) {
  const copy = approvalCopy(teacher);

  return (
    <Alert variant={copy.variant} title={copy.title}>
      <p>{copy.body}</p>
      {teacher.approval_status === 'rejected' && teacher.rejection_reason !== null ? (
        <p className="mt-2 font-semibold text-ink">Admin note: {teacher.rejection_reason}</p>
      ) : null}
      {teacher.approval_status === 'rejected' ? (
        <p className="mt-3">
          <Link
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
            href="/onboarding/teacher/review#review-corrections"
          >
            Review corrections and resubmit
          </Link>
        </p>
      ) : null}
      {action !== undefined ? (
        <p className="mt-3">
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm hover:bg-accent-hover"
            href={action.href}
          >
            {action.label}
          </Link>
        </p>
      ) : null}
    </Alert>
  );
}
