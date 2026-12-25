import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';

import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export type StatusCardTone = 'success' | 'info' | 'warning' | 'danger';

export interface StatusCardAction {
  href: string;
  label: string;
}

export interface StatusCardStep {
  label: string;
  description: string;
}

const toneClasses: Record<StatusCardTone, { strip: string; icon: string }> = {
  success: {
    strip: 'border-l-success',
    icon: 'bg-success-soft text-success',
  },
  info: {
    strip: 'border-l-info',
    icon: 'bg-info-soft text-info',
  },
  warning: {
    strip: 'border-l-warning',
    icon: 'bg-warning-soft text-warning',
  },
  danger: {
    strip: 'border-l-danger',
    icon: 'bg-danger-soft text-danger',
  },
};

const primaryActionClass =
  'inline-flex min-h-11 w-full items-center justify-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast shadow-sm transition-colors hover:bg-accent-hover sm:w-auto lg:shrink-0';

export function AccountStatusCard({
  regionLabel,
  tone,
  icon: Icon,
  title,
  body,
  detail,
  action,
  note,
  steps,
}: {
  regionLabel: string;
  tone: StatusCardTone;
  icon: LucideIcon;
  title: string;
  body: string;
  detail?: string;
  action?: StatusCardAction | null;
  note?: { label: string; text: string } | null;
  steps?: readonly StatusCardStep[];
}) {
  const toneClass = toneClasses[tone];

  return (
    <Card
      role="region"
      aria-label={regionLabel}
      className={cn('overflow-hidden border-l-4 bg-surface/90', toneClass.strip)}
    >
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-control',
                toneClass.icon,
              )}
            >
              <Icon aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-snug text-ink">{title}</h2>
              <p className="mt-1 text-sm leading-6 text-ink-secondary">{body}</p>
              {detail === undefined ? null : (
                <p className="mt-1 text-sm leading-6 text-ink-secondary">{detail}</p>
              )}
            </div>
          </div>

          {action === undefined || action === null ? null : (
            <Link className={primaryActionClass} href={action.href}>
              {action.label}
            </Link>
          )}
        </div>

        {note === undefined || note === null ? null : (
          <figure className="mt-4 rounded-control border border-warning/20 bg-warning-soft/65 px-4 py-3">
            <figcaption className="text-xs font-semibold uppercase tracking-[0.12em] text-warning">
              {note.label}
            </figcaption>
            <blockquote className="mt-1 text-sm font-medium leading-6 text-ink">
              &ldquo;{note.text}&rdquo;
            </blockquote>
          </figure>
        )}

        {steps === undefined || steps.length === 0 ? null : (
          <div className="mt-4 border-t border-line/80 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-secondary">
              Next steps
            </h3>
            <ol className="mt-3 grid gap-2.5 md:grid-cols-3">
              {steps.map((step, index) => (
                <li
                  key={step.label}
                  className="flex min-w-0 items-start gap-3 rounded-control border border-line/80 bg-canvas/55 p-3"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{step.label}</p>
                    <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Card>
  );
}
