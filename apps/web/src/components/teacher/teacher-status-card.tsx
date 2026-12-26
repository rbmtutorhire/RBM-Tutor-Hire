import type { TeacherSummary } from '@rbm/contracts';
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
}

const correctionSteps: readonly StatusCardStep[] = [
  {
    label: 'Review the corrections',
    description: 'Open your review page and read what the admin team asked you to fix.',
  },
  {
    label: 'Update the flagged sections',
    description: 'Fix the profile details, documents or agreement mentioned in the note.',
  },
  {
    label: 'Resubmit for review',
    description: 'Send the updated profile to the admin team from the review page.',
  },
];

function statusCopy(teacher: TeacherSummary): StatusCopy {
  if (teacher.is_banned) {
    return {
      tone: 'danger',
      icon: Ban,
      title: 'Account banned',
      body: 'Your teacher account is banned. Contact the admin team if you believe this is a mistake.',
    };
  }

  if (teacher.account_status === 'suspended') {
    return {
      tone: 'danger',
      icon: Ban,
      title: 'Account suspended',
      body: 'Your teacher account is suspended. Contact the admin team to restore access.',
    };
  }

  if (teacher.approval_status === 'approved') {
    return {
      tone: 'success',
      icon: ShieldCheck,
      title: 'Profile approved',
      body: 'Schools can find and request you. Keep your documents and availability up to date; changing a critical detail may reopen review.',
    };
  }

  if (teacher.approval_status === 'pending') {
    return {
      tone: 'info',
      icon: Clock3,
      title: 'Profile under review',
      body: 'The admin team is reviewing your profile. You can view your submitted details or change your mobile number while you wait; you are not requestable until approved.',
    };
  }

  if (teacher.approval_status === 'rejected') {
    return {
      tone: 'danger',
      icon: ShieldAlert,
      title: 'Corrections required',
      body: 'The admin team asked for changes before approval. Review the corrections, update the flagged sections and resubmit. You keep access and your progress is saved.',
    };
  }

  return {
    tone: 'info',
    icon: CircleAlert,
    title: 'Profile not submitted',
    body: 'Complete onboarding and submit your profile for admin review. You are not requestable by schools until it is approved.',
  };
}

function nextStatusAction(
  teacher: TeacherSummary,
  profileCompleted: boolean,
): StatusCardAction | null {
  if (teacher.is_banned || teacher.account_status === 'suspended') {
    return null;
  }

  if (teacher.approval_status === 'rejected') {
    return {
      href: '/onboarding/teacher/review#review-corrections',
      label: 'Review corrections',
    };
  }

  if (teacher.approval_status === 'pending') {
    return { href: '/onboarding/teacher/review', label: 'View submitted profile' };
  }

  if (teacher.approval_status === 'approved') {
    return { href: '/onboarding/teacher/review', label: 'Review your profile' };
  }

  if (!profileCompleted) {
    return { href: '/onboarding/teacher', label: 'Continue onboarding' };
  }

  return { href: '/onboarding/teacher/review', label: 'Review and submit' };
}

export function TeacherStatusCard({
  teacher,
  profileCompleted,
  showSteps = true,
  action,
}: {
  teacher: TeacherSummary;
  profileCompleted: boolean;
  showSteps?: boolean;
  action?: StatusCardAction | null;
}) {
  const copy = statusCopy(teacher);
  const resolvedAction =
    action === undefined ? nextStatusAction(teacher, profileCompleted) : action;
  const rejected =
    !(teacher.is_banned || teacher.account_status === 'suspended') &&
    teacher.approval_status === 'rejected';

  return (
    <AccountStatusCard
      regionLabel="Teacher account status"
      tone={copy.tone}
      icon={copy.icon}
      title={copy.title}
      body={copy.body}
      action={resolvedAction}
      note={
        rejected && teacher.rejection_reason !== null
          ? { label: 'Admin note', text: teacher.rejection_reason }
          : null
      }
      steps={rejected && showSteps ? correctionSteps : undefined}
      compact={rejected}
    />
  );
}
