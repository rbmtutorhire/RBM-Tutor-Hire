'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { RegisterRequest } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Spinner } from '@/components/ui/spinner';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { registerFormSchema, type RegisterFormValues } from '@/lib/auth-schemas';
import { roleHome } from '@/lib/routes';
import { cn } from '@/lib/utils';

const knownFields = new Set([
  'full_name',
  'school_name',
  'contact_person',
  'email',
  'mobile',
  'password',
  'confirm_password',
]);

export default function RegisterPage() {
  const router = useRouter();
  const { status, user, login } = useAuth();
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const legalQuery = useQuery({
    queryKey: ['legal', 'current'],
    queryFn: api.legal.current,
  });

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      role: 'teacher',
      full_name: '',
      school_name: '',
      contact_person: '',
      email: '',
      mobile: '',
      password: '',
      confirm_password: '',
      agree: false,
    },
  });

  const role = watch('role');

  useEffect(() => {
    if (status === 'authenticated' && user !== null) {
      router.replace(roleHome(user.role, user.admin));
    }
  }, [status, user, router]);

  function chooseRole(nextRole: 'teacher' | 'school'): void {
    setValue('role', nextRole);
    clearErrors(['full_name', 'school_name', 'contact_person']);
  }

  async function onSubmit(values: RegisterFormValues): Promise<void> {
    setApiError(null);

    if (legalQuery.data === undefined) {
      setApiError(
        new ApiError('UNKNOWN_ERROR', 0, 'The legal documents are still loading. Try again.'),
      );
      return;
    }

    const body: RegisterRequest = {
      email: values.email,
      password: values.password,
      role: values.role,
      mobile: values.mobile,
      consents: {
        terms_version: legalQuery.data.terms.version,
        privacy_version: legalQuery.data.privacy.version,
      },
      ...(values.role === 'teacher'
        ? { full_name: values.full_name }
        : { school_name: values.school_name, contact_person: values.contact_person }),
    };

    try {
      await api.auth.register(body);

      if (process.env.NODE_ENV !== 'production') {
        const session = await login({ email: values.email, password: values.password });
        router.replace(roleHome(session.role, session.admin));
        return;
      }

      window.sessionStorage.setItem('rbm.pendingEmail', values.email);
      setSubmittedEmail(values.email);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'Account creation failed. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      for (const [field, message] of Object.entries(fields)) {
        if (knownFields.has(field)) {
          setError(field as keyof RegisterFormValues, { type: 'server', message });
        }
      }

      if (failure.code === 'LEGAL_VERSION_OUTDATED') {
        void legalQuery.refetch();
      }
    }
  }

  if (submittedEmail !== null) {
    return (
      <AuthCard
        title="Check your inbox"
        description={`We sent a verification link to ${submittedEmail}. Open it to activate your account.`}
        footer={
          <p>
            Wrong email?{' '}
            <Link className="font-semibold text-primary underline" href="/auth/register">
              Start again
            </Link>
          </p>
        }
      >
        <div className="space-y-4">
          <Alert variant="info" title="No separate sign-in step">
            The verification link signs you in and opens your onboarding.
          </Alert>
          <Link
            className="text-sm font-semibold text-primary underline"
            href={`/auth/verify-email?email=${encodeURIComponent(submittedEmail)}`}
          >
            Resend the verification email
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      description="Choose the account that fits you. Admin accounts are invite-only."
      footer={
        <p>
          Already registered?{' '}
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Sign in
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div
          role="group"
          aria-label="Account type"
          className="grid grid-cols-2 gap-2 rounded-control bg-subtle p-1"
        >
          <button
            type="button"
            aria-pressed={role === 'teacher'}
            className={cn(
              'rounded-control px-3 py-2 text-sm font-semibold transition-colors',
              role === 'teacher' ? 'bg-surface text-primary shadow-sm' : 'text-ink-secondary',
            )}
            onClick={() => chooseRole('teacher')}
          >
            I am a teacher
          </button>
          <button
            type="button"
            aria-pressed={role === 'school'}
            className={cn(
              'rounded-control px-3 py-2 text-sm font-semibold transition-colors',
              role === 'school' ? 'bg-surface text-primary shadow-sm' : 'text-ink-secondary',
            )}
            onClick={() => chooseRole('school')}
          >
            I represent a school
          </button>
        </div>

        {apiError !== null ? <RegisterAlert error={apiError} /> : null}

        {role === 'teacher' ? (
          <FormField id="full_name" label="Full name" error={errors.full_name?.message}>
            <Input autoComplete="name" placeholder="Your full name" {...register('full_name')} />
          </FormField>
        ) : (
          <>
            <FormField id="school_name" label="School name" error={errors.school_name?.message}>
              <Input
                autoComplete="organization"
                placeholder="School name"
                {...register('school_name')}
              />
            </FormField>
            <FormField
              id="contact_person"
              label="Contact person"
              error={errors.contact_person?.message}
            >
              <Input
                autoComplete="name"
                placeholder="Who should we contact?"
                {...register('contact_person')}
              />
            </FormField>
          </>
        )}

        <FormField id="email" label="Email" error={errors.email?.message}>
          <Input
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            {...register('email')}
          />
        </FormField>

        <FormField
          id="mobile"
          label="Mobile number"
          hint="10-digit Indian mobile number. We verify it on WhatsApp."
          error={errors.mobile?.message}
        >
          <Input
            autoComplete="tel-national"
            inputMode="numeric"
            maxLength={10}
            placeholder="9876543210"
            {...register('mobile')}
          />
        </FormField>

        <FormField
          id="password"
          label="Password"
          hint="At least 8 characters. Avoid common passwords."
          error={errors.password?.message}
        >
          <PasswordInput autoComplete="new-password" {...register('password')} />
        </FormField>

        <FormField
          id="confirm_password"
          label="Confirm password"
          error={errors.confirm_password?.message}
        >
          <PasswordInput autoComplete="new-password" {...register('confirm_password')} />
        </FormField>

        <div className="space-y-2">
          <label className="flex items-start gap-3 text-sm text-ink-secondary">
            <input
              type="checkbox"
              className="mt-1 size-4 rounded border-line-strong accent-primary"
              {...register('agree')}
            />
            <span>
              I accept the{' '}
              {legalQuery.data === undefined ? (
                <span className="font-semibold text-ink-muted">terms</span>
              ) : (
                <a
                  className="font-semibold text-primary underline"
                  href={legalQuery.data.terms.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  terms
                </a>
              )}{' '}
              and{' '}
              {legalQuery.data === undefined ? (
                <span className="font-semibold text-ink-muted">privacy policy</span>
              ) : (
                <a
                  className="font-semibold text-primary underline"
                  href={legalQuery.data.privacy.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  privacy policy
                </a>
              )}
              .
            </span>
          </label>
          {errors.agree?.message !== undefined ? (
            <p className="text-sm text-danger">{errors.agree.message}</p>
          ) : null}
        </div>

        {legalQuery.isError ? (
          <Alert variant="warning" title="Legal documents unavailable">
            <div className="flex items-center justify-between gap-3">
              <span>We need the current terms and privacy versions before you can register.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void legalQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          </Alert>
        ) : null}

        {legalQuery.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner className="size-4" /> Loading legal documents
          </div>
        ) : null}

        <Button
          className="w-full"
          size="lg"
          type="submit"
          loading={isSubmitting}
          disabled={legalQuery.data === undefined}
        >
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}

function RegisterAlert({ error }: { error: ApiError }) {
  if (error.code === 'ALREADY_EXISTS') {
    return (
      <Alert variant="error" title="Account already exists">
        An account with that email or mobile already exists. Try signing in or resetting your
        password.
      </Alert>
    );
  }

  if (error.code === 'LEGAL_VERSION_OUTDATED') {
    return (
      <Alert variant="warning" title="Terms changed">
        The terms or privacy policy was updated. Review the current versions and submit again.
      </Alert>
    );
  }

  if (error.code === 'RATE_LIMITED') {
    return (
      <Alert variant="warning" title="Too many attempts">
        Wait a few minutes before trying again.
      </Alert>
    );
  }

  return (
    <Alert variant="error" title="Could not create the account">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}
