'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { maskMobile } from '@/lib/routes';
import {
  nextTeacherOnboardingStep,
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const next = nextTeacherOnboardingStep('agreement');
const previous = previousTeacherOnboardingStep('agreement');

export function AgreementStep() {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [checked, setChecked] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const acceptRef = useRef<HTMLInputElement>(null);
  const currentQuery = useQuery({
    queryKey: ['teacher', 'agreement'],
    queryFn: api.teacher.agreement.current,
  });
  const acceptMutation = useMutation({
    mutationFn: api.teacher.agreement.accept,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['teacher', 'agreement'] });
    },
  });

  useEffect(() => {
    if (acceptMutation.isError) {
      revealFirstError(rootRef.current);
    }
  }, [acceptMutation.isError]);

  async function acceptAndContinue(destination: 'next' | 'dashboard'): Promise<void> {
    const agreement = currentQuery.data;

    if (agreement === undefined || acceptMutation.isPending) {
      return;
    }

    if (!agreement.accepted && !checked) {
      setValidationError('Read the terms and tick the acceptance box before continuing.');
      revealFirstError(rootRef.current);
      window.setTimeout(() => acceptRef.current?.focus({ preventScroll: true }), 0);
      return;
    }

    setValidationError(null);

    if (!agreement.accepted) {
      try {
        await acceptMutation.mutateAsync({
          terms_version: agreement.terms_version,
          commission_rate: agreement.commission_rate_applicable,
        });
      } catch {
        return;
      }
    }

    if (destination === 'dashboard' || next === null) {
      router.push('/teacher');
      return;
    }

    router.push(teacherOnboardingPath(next));
  }

  useOnboardingSaveExit(async () => acceptAndContinue('dashboard'));

  if (currentQuery.isLoading) {
    return <PageLoader label="Loading the agreement" />;
  }

  if (currentQuery.isError || currentQuery.data === undefined) {
    return (
      <Alert variant="error" title="Could not load the agreement">
        Refresh the page and try again.
      </Alert>
    );
  }

  const agreement = currentQuery.data;
  const canContinue = agreement.accepted || checked;

  return (
    <div ref={rootRef} className="space-y-6">
      {agreement.accepted ? (
        <Alert variant="success" title="Agreement accepted">
          <span className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            You accepted version {agreement.terms_version}.
          </span>
        </Alert>
      ) : null}

      {validationError !== null ? (
        <Alert variant="error" title="Could not continue">
          {validationError}
        </Alert>
      ) : null}

      {acceptMutation.isError ? (
        <Alert variant="error" title="Could not accept the agreement">
          {acceptMutation.error instanceof Error ? acceptMutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Commission agreement</h2>
          <p className="text-sm text-ink-secondary">Version {agreement.terms_version}</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-control bg-subtle p-4">
              <dt className="text-sm text-ink-secondary">Your commission rate</dt>
              <dd className="mt-1 text-2xl font-semibold text-primary">
                {agreement.commission_rate_applicable}%
              </dd>
            </div>
            <div className="rounded-control bg-subtle p-4">
              <dt className="text-sm text-ink-secondary">Minimum commission</dt>
              <dd className="mt-1 text-2xl font-semibold text-primary">
                {inr.format(agreement.min_commission)}
              </dd>
            </div>
          </dl>

          <div
            className="max-h-80 overflow-y-auto rounded-control border border-line bg-surface p-4 text-sm leading-6 text-ink"
            role="region"
            aria-label="Agreement terms"
            tabIndex={0}
          >
            <div className="whitespace-pre-wrap">{agreement.terms_text}</div>
          </div>

          {!agreement.accepted ? (
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line p-3 text-sm leading-6 text-ink">
              <input
                ref={acceptRef}
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 rounded border-line-strong accent-primary"
                checked={checked}
                onChange={(event) => {
                  setChecked(event.target.checked);
                  setValidationError(null);
                }}
              />
              <span>
                I have read and accept the commission terms for version {agreement.terms_version}.
              </span>
            </label>
          ) : null}

          <div className="space-y-2 rounded-control border border-line bg-subtle p-4">
            <h3 className="text-sm font-semibold text-ink">Contact on file</h3>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-ink-secondary">Phone</dt>
                <dd className="mt-0.5 break-words font-semibold text-ink">
                  {maskMobile(user?.mobile ?? null)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-ink-secondary">Email</dt>
                <dd className="mt-0.5 break-all font-semibold text-ink">
                  {user?.email ?? 'Not set'}
                </dd>
              </div>
            </dl>
          </div>
        </CardContent>
      </Card>

      <OnboardingActions
        previous={previous}
        primaryLabel={agreement.accepted ? 'Continue' : 'Accept and continue'}
        primaryLoading={acceptMutation.isPending}
        primaryDisabled={!canContinue}
        hint={canContinue ? undefined : 'Read the terms and tick the acceptance box to continue.'}
        onPrimary={() => void acceptAndContinue('next')}
      />
    </div>
  );
}
