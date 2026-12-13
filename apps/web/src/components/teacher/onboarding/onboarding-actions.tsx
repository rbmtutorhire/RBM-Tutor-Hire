'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { teacherOnboardingPath, type TeacherOnboardingStepSlug } from '@/lib/teacher-onboarding';

interface OnboardingActionsProps {
  previous: TeacherOnboardingStepSlug | null;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  hint?: ReactNode;
  secondary?: ReactNode;
}

export function OnboardingActions({
  previous,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  primaryLoading = false,
  hint,
  secondary,
}: OnboardingActionsProps) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
      <div className="mx-auto flex w-full max-w-[45rem] flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {previous === null ? (
          <span aria-hidden="true" className="hidden sm:block" />
        ) : (
          <Link
            className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-primary underline sm:justify-start"
            href={teacherOnboardingPath(previous)}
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
          </div>
        </div>
      </div>
    </div>
  );
}
