import type { PipelineStatus } from '@rbm/contracts';

import { adminStatusLabels, statusTone, teacherStatusLabel } from '@/lib/requests';
import { cn } from '@/lib/utils';

const tones = {
  neutral: 'bg-subtle text-ink-secondary',
  info: 'bg-info-soft text-info',
  highlight: 'bg-accent-soft text-accent-text',
  primary: 'bg-primary-soft text-primary',
  warning: 'bg-warning-soft text-warning',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
} as const;

export function RequestStatusBadge({
  status,
  audience = 'admin',
  reasonSource = null,
  className,
}: {
  status: PipelineStatus;
  audience?: 'admin' | 'teacher';
  reasonSource?: 'teacher' | 'school' | 'admin' | null;
  className?: string;
}) {
  const label =
    audience === 'teacher' ? teacherStatusLabel(status, reasonSource) : adminStatusLabels[status];

  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
        tones[statusTone(status)],
        className,
      )}
    >
      {label}
    </span>
  );
}
