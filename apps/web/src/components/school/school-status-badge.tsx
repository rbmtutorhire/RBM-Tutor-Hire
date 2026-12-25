import type { SchoolSummary } from '@rbm/contracts';
import { Ban, Clock3, CircleAlert, ShieldAlert, ShieldCheck, type LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

type StatusTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const toneClasses: Record<StatusTone, string> = {
  success: 'border-success/20 bg-success-soft text-success',
  info: 'border-info/20 bg-info-soft text-info',
  warning: 'border-warning/20 bg-warning-soft text-warning',
  danger: 'border-danger/20 bg-danger-soft text-danger',
  neutral: 'border-line bg-subtle text-ink-secondary',
};

function statusForSchool(
  school: SchoolSummary | undefined,
  loading: boolean,
): { label: string; tone: StatusTone; icon: LucideIcon } {
  if (loading || school === undefined) {
    return {
      label: loading ? 'Loading status' : 'Status unavailable',
      tone: 'neutral',
      icon: loading ? Clock3 : CircleAlert,
    };
  }

  if (school.is_active === false) {
    return { label: 'Account blocked', tone: 'danger', icon: Ban };
  }

  if (school.approval_status === 'approved' && !school.verification_required) {
    return { label: 'Verified', tone: 'success', icon: ShieldCheck };
  }

  if (school.approval_status === 'pending') {
    return { label: 'Verification pending', tone: 'info', icon: Clock3 };
  }

  if (school.approval_status === 'rejected') {
    return { label: 'Not approved', tone: 'warning', icon: ShieldAlert };
  }

  if (school.onboarding_version === 2 && school.verification_required) {
    return { label: 'Review required', tone: 'warning', icon: CircleAlert };
  }

  if (!school.profile_completed) {
    return { label: 'Profile incomplete', tone: 'warning', icon: CircleAlert };
  }

  return { label: 'Not submitted', tone: 'neutral', icon: Clock3 };
}

export function SchoolStatusBadge({
  school,
  loading = false,
  className,
}: {
  school: SchoolSummary | undefined;
  loading?: boolean;
  className?: string;
}) {
  const status = statusForSchool(school, loading);
  const Icon = status.icon;

  return (
    <span
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        toneClasses[status.tone],
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {status.label}
    </span>
  );
}
