'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

interface OnboardingStepActionsProps {
  previousHref?: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  hint?: ReactNode;
  secondary?: ReactNode;
}

export function OnboardingStepActions({
  previousHref,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  primaryLoading = false,
  hint,
  secondary,
}: OnboardingStepActionsProps) {
  return (
    <div className="rounded-card border border-line bg-surface/95 p-4 shadow-[0_10px_28px_rgb(15_23_42/0.05)] sm:p-5">
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {previousHref === undefined ? (
          <span aria-hidden="true" className="hidden sm:block" />
        ) : (
          <Link
            className="inline-flex min-h-11 items-center justify-center rounded-control px-2 text-sm font-semibold text-primary underline sm:justify-start"
            href={previousHref}
          >
            Back
          </Link>
        )}

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
          {hint === undefined ? null : (
            <p className="text-center text-xs leading-5 text-ink-muted sm:max-w-64 sm:text-right">
              {hint}
            </p>
          )}
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            {secondary}
            {primaryLabel === undefined ? null : (
              <Button
                type="button"
                size="lg"
                className="w-full sm:w-auto"
                loading={primaryLoading}
                disabled={primaryDisabled}
                onClick={onPrimary}
              >
                {primaryLabel}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
