import type { SchoolSummary } from '@rbm/contracts';
import Link from 'next/link';

import { Alert } from '@/components/ui/alert';

function approvalCopy(school: SchoolSummary): {
  variant: 'info' | 'success' | 'warning' | 'error';
  title: string;
  body: string;
} {
  const verifiedFlow = school.onboarding_version === 2;

  if (school.approval_status === 'approved') {
    return {
      variant: 'success',
      title: 'School verified',
      body: verifiedFlow
        ? 'You can publish requirements and receive teacher profiles. Changing a critical detail reopens verification.'
        : 'The admin team can send teacher profiles to your requirements.',
    };
  }

  if (school.approval_status === 'pending') {
    return {
      variant: 'info',
      title: 'Verification pending',
      body: verifiedFlow
        ? 'The admin team is reviewing your school. You can save draft requirements now; publishing unlocks after approval.'
        : 'Your profile is in the admin verification queue. You can post requirements now; candidate profiles arrive after approval.',
    };
  }

  if (school.approval_status === 'rejected') {
    return {
      variant: 'warning',
      title: 'Verification not approved',
      body: verifiedFlow
        ? 'Correct the details the admin team asked about, verify both contacts again if you changed them, and resubmit. Publishing stays locked until approval.'
        : 'Update your school profile and ask the admin team to review it again. You can still post requirements.',
    };
  }

  if (verifiedFlow && school.verification_required) {
    return {
      variant: 'warning',
      title: 'Review required after changes',
      body: 'You changed details on a verified school. Check both contacts are verified, then resubmit so the admin team can review the update. Publishing is paused until approval.',
    };
  }

  return {
    variant: 'info',
    title: 'Profile not submitted',
    body: verifiedFlow
      ? 'Complete the identity, location and contact sections, verify the phone and email, then submit for admin review.'
      : 'Save your school details and complete the profile to join the verification queue.',
  };
}

export function SchoolStatusBanner({
  school,
  hideCompletionWarning = false,
  action,
}: {
  school: SchoolSummary;
  hideCompletionWarning?: boolean;
  action?: { href: string; label: string };
}) {
  if (school.is_active === false) {
    return (
      <Alert variant="error" title="This school account is blocked">
        <p>{school.block_reason ?? 'Contact the admin team for details.'}</p>
        <p className="mt-2">
          You can still read your profile and requirements, but creating or changing data is
          refused.
        </p>
      </Alert>
    );
  }

  const copy = approvalCopy(school);

  return (
    <div className="space-y-3">
      <Alert variant={copy.variant} title={copy.title}>
        <p>{copy.body}</p>
        {school.approval_status === 'rejected' && school.rejection_reason !== null ? (
          <p className="mt-2 font-semibold text-ink">Admin note: {school.rejection_reason}</p>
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
      {school.profile_completed || hideCompletionWarning ? null : (
        <Alert variant="warning" title="Complete your school profile">
          Add the school contact, address, district, board and type, then complete the profile to
          move it to pending verification.
        </Alert>
      )}
    </div>
  );
}
