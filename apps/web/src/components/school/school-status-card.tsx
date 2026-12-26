import type { SchoolSummary } from '@rbm/contracts';
import { Ban, CircleAlert, Clock3, ShieldAlert, ShieldCheck, type LucideIcon } from 'lucide-react';

import {
  AccountStatusCard,
  type StatusCardAction,
  type StatusCardStep,
  type StatusCardTone,
} from '@/components/account-status-card';

interface StatusCopy {
  tone: StatusCardTone;
  icon: LucideIcon;
  title: string;
  body: string;
  detail?: string;
}

const correctionSteps: readonly StatusCardStep[] = [
  {
    label: 'Update your profile',
    description: 'Fix the details the admin team asked about.',
  },
  {
    label: 'Verify changed contacts',
    description: 'Re-verify phone and email if you changed either.',
  },
  {
    label: 'Resubmit for review',
    description: 'Send the updated profile for admin review.',
  },
];

function statusCopy(school: SchoolSummary, hideCompletionWarning: boolean): StatusCopy {
  const verifiedFlow = school.onboarding_version === 2;

  if (school.is_active === false) {
    return {
      tone: 'danger',
      icon: Ban,
      title: 'This school account is blocked',
      body: school.block_reason ?? 'Contact the admin team for details.',
      detail:
        'You can still read your profile and requirements, but creating or changing data is refused.',
    };
  }

  if (school.approval_status === 'approved' && !(verifiedFlow && school.verification_required)) {
    return {
      tone: 'success',
      icon: ShieldCheck,
      title: 'School verified',
      body: verifiedFlow
        ? 'You can publish requirements and receive teacher profiles. Changing a critical detail reopens verification.'
        : 'The admin team can send teacher profiles to your requirements.',
    };
  }

  if (school.approval_status === 'pending') {
    return {
      tone: 'info',
      icon: Clock3,
      title: 'Verification pending',
      body: verifiedFlow
        ? 'The admin team is reviewing your school. You can save draft requirements now; publishing unlocks after approval.'
        : 'Your profile is in the admin verification queue. You can post requirements now; candidate profiles arrive after approval.',
    };
  }

  if (school.approval_status === 'rejected') {
    return {
      tone: 'danger',
      icon: ShieldAlert,
      title: 'Verification not approved',
      body: verifiedFlow
        ? 'The admin team asked for changes before approval. Publishing stays locked until the corrected profile is approved.'
        : 'The admin team asked for changes before approval. You can still post requirements while the profile is updated.',
    };
  }

  if (verifiedFlow && school.verification_required) {
    return {
      tone: 'warning',
      icon: CircleAlert,
      title: 'Review required after changes',
      body: 'You changed details on a verified school. Check both contacts are verified, then resubmit so the admin team can review the update. Publishing is paused until approval.',
    };
  }

  if (!school.profile_completed && !hideCompletionWarning) {
    return {
      tone: 'warning',
      icon: CircleAlert,
      title: 'Complete your school profile',
      body: verifiedFlow
        ? 'Finish the identity, location and contact sections, verify both contacts, then submit for admin review.'
        : 'Add the school contact, address, district, board and type, then complete the profile to move it to pending verification.',
    };
  }

  return {
    tone: 'info',
    icon: Clock3,
    title: 'Profile not submitted',
    body: verifiedFlow
      ? 'Review your school details and submit the profile for admin review.'
      : 'Save your school details and complete the profile to join the verification queue.',
  };
}

function nextStatusAction(school: SchoolSummary): StatusCardAction | null {
  const verifiedFlow = school.onboarding_version === 2;

  if (school.is_active === false) {
    return null;
  }

  if (school.approval_status === 'approved' && !(verifiedFlow && school.verification_required)) {
    return null;
  }

  if (school.approval_status === 'pending') {
    return { href: '/school/requirements/new', label: 'Prepare a draft requirement' };
  }

  if (school.approval_status === 'rejected') {
    return { href: '/school/profile', label: 'Review corrections' };
  }

  if (verifiedFlow && school.verification_required) {
    return { href: '/onboarding/school/review', label: 'Review and submit' };
  }

  if (!school.profile_completed) {
    return verifiedFlow
      ? { href: '/onboarding/school', label: 'Continue onboarding' }
      : { href: '/school/profile', label: 'Open school profile' };
  }

  if (verifiedFlow && !(school.contact_phone_verified && school.contact_email_verified)) {
    return { href: '/onboarding/school/contact', label: 'Verify contact' };
  }

  if (verifiedFlow) {
    return { href: '/onboarding/school/review', label: 'Review and submit' };
  }

  return { href: '/school/requirements/new', label: 'Post a requirement' };
}

export function SchoolStatusCard({
  school,
  showSteps = true,
  hideCompletionWarning = false,
  action,
}: {
  school: SchoolSummary;
  showSteps?: boolean;
  hideCompletionWarning?: boolean;
  action?: StatusCardAction | null;
}) {
  const copy = statusCopy(school, hideCompletionWarning);
  const resolvedAction = action === undefined ? nextStatusAction(school) : action;
  const rejected = school.is_active !== false && school.approval_status === 'rejected';

  return (
    <AccountStatusCard
      regionLabel="School account status"
      tone={copy.tone}
      icon={copy.icon}
      title={copy.title}
      body={copy.body}
      detail={copy.detail}
      action={resolvedAction}
      note={
        rejected && school.rejection_reason !== null
          ? { label: 'Admin note', text: school.rejection_reason }
          : null
      }
      steps={rejected && showSteps ? correctionSteps : undefined}
      compact={rejected}
    />
  );
}
