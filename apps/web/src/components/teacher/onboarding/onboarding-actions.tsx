'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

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
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalTarget(
      document.querySelector<HTMLElement>('.teacher-onboarding') ?? document.body,
    );
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;

    if (viewport === null) {
      return;
    }

    const updateOffset = () => {
      if (viewport.scale > 1.05) {
        setKeyboardOffset(0);
        return;
      }

      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      setKeyboardOffset(covered > 120 ? Math.round(covered) : 0);
    };

    updateOffset();
    viewport.addEventListener('resize', updateOffset);
    viewport.addEventListener('scroll', updateOffset);

    return () => {
      viewport.removeEventListener('resize', updateOffset);
      viewport.removeEventListener('scroll', updateOffset);
    };
  }, []);

  const actions = (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgb(15_23_42/0.06)] backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none"
      style={keyboardOffset > 0 ? { bottom: keyboardOffset } : undefined}
    >
      <div className="mx-auto flex w-full max-w-[45rem] flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        {previous === null ? (
          <span aria-hidden="true" className="hidden sm:block" />
        ) : (
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-primary underline sm:self-auto"
            href={teacherOnboardingPath(previous)}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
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
              className="min-h-12 w-full sm:w-auto"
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

  return (
    <>
      {keyboardOffset > 0 ? (
        <div aria-hidden="true" className="sm:hidden" style={{ height: keyboardOffset }} />
      ) : null}
      {portalTarget === null ? null : createPortal(actions, portalTarget)}
    </>
  );
}
