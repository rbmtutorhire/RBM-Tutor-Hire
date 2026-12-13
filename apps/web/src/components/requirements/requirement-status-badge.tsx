import type { RequirementStatus } from '@rbm/contracts';

import { cn } from '@/lib/utils';

const styles: Record<RequirementStatus, string> = {
  draft: 'bg-primary-soft text-primary',
  open: 'bg-success-soft text-success',
  on_hold: 'bg-warning-soft text-warning',
  closed: 'bg-subtle text-ink-secondary',
};

const labels: Record<RequirementStatus, string> = {
  draft: 'Draft',
  open: 'Open',
  on_hold: 'On hold',
  closed: 'Closed',
};

export function RequirementStatusBadge({
  status,
  className,
}: {
  status: RequirementStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
        styles[status],
        className,
      )}
    >
      {labels[status]}
    </span>
  );
}
