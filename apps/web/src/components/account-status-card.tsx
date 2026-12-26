import { FileText, type LucideIcon } from 'lucide-react';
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

const toneClasses: Record<StatusCardTone, { strip: string; icon: string; surface: string }> = {
  success: {
    strip: 'border-l-success',
    icon: 'bg-success-soft text-success',
    surface: 'bg-success-soft/60',
  },
  info: {
    strip: 'border-l-info',
    icon: 'bg-info-soft text-info',
    surface: 'bg-info-soft/60',
  },
  warning: {
    strip: 'border-l-warning',
    icon: 'bg-warning-soft text-warning',
    surface: 'bg-warning-soft/70',
  },
  danger: {
    strip: 'border-l-danger',
    icon: 'bg-danger-soft text-danger',
    surface: 'bg-danger-soft/70',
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
  compact = false,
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
  compact?: boolean;
}) {
  const toneClass = toneClasses[tone];

  if (compact) {
    return (
      <Card
        role="region"
        aria-label={regionLabel}
        className={cn('overflow-hidden border-l-4', toneClass.strip, toneClass.surface)}
      >
        <div className="p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-control',
                  toneClass.icon,
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold leading-snug text-ink">{title}</h2>
                <p className="mt-0.5 text-sm leading-5 text-ink-secondary">{body}</p>
                {detail === undefined ? null : (
                  <p className="mt-0.5 text-sm leading-5 text-ink-secondary">{detail}</p>
                )}
                {note === undefined || note === null ? null : (
                  <div className="mt-2 flex items-start gap-2 rounded-control border border-danger/30 bg-danger-soft/70 px-3 py-2">
                    <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
                    <p className="text-sm leading-5 text-ink">
                      <span className="font-semibold text-danger">{note.label}:</span> {note.text}
                    </p>
                  </div>
                )}
                {steps === undefined || steps.length === 0 ? null : (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                    <span className="font-semibold text-ink-secondary">Next:</span>
                    {steps.map((step, index) => (
                      <span
                        key={step.label}
                        className="inline-flex items-center rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-secondary"
                      >
                        {index + 1}. {step.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {action === undefined || action === null ? null : (
              <Link className={primaryActionClass} href={action.href}>
                {action.label}
              </Link>
            )}
          </div>
        </div>
      </Card>
    );
  }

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
