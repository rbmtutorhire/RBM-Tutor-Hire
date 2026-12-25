import type { PipelineCard } from '@rbm/contracts';

import { adminStatusLabels, statusTone } from '@/lib/requests';
import { isNoShowCard } from '@/lib/school-pipeline';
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

export function SchoolCandidateStatusBadge({
  status,
  interviewStatus = null,
  label,
  className,
}: {
  status: PipelineCard['status'];
  interviewStatus?: PipelineCard['interview']['status'];
  label?: string;
  className?: string;
}) {
  const noShow = isNoShowCard({
    status,
    interview: { date: null, time: null, mode: null, status: interviewStatus },
  });
  const resolvedLabel = label ?? (noShow ? 'No show' : adminStatusLabels[status]);
  const tone = noShow ? 'danger' : statusTone(status);

  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
        tones[tone],
        className,
      )}
    >
      {resolvedLabel}
    </span>
  );
}
