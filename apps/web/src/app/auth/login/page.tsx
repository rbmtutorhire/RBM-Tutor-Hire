'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { PasswordInput } from '@/components/ui/password-input';
import { ApiError, fieldErrors } from '@/lib/api-client';
import { loginFormSchema, type LoginFormValues } from '@/lib/auth-schemas';
import { roleHome, safeNextPath } from '@/lib/routes';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const { login, status, user } = useAuth();
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (status === 'authenticated' && user !== null) {
      router.replace(safeNextPath(next, roleHome(user.role)));
    }
  }, [status, user, next, router]);

  async function onSubmit(values: LoginFormValues): Promise<void> {
    setApiError(null);

    try {
      const session = await login(values);
      router.replace(safeNextPath(next, roleHome(session.role)));
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'Sign in failed. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      for (const [field, message] of Object.entries(fields)) {
        if (field === 'email' || field === 'password') {
          setError(field, { type: 'server', message });
        }
      }
    }
  }

  const email = watch('email');

  return (
    <AuthCard
      title="Sign in"
      description="Use the email and password you registered with."
      footer={
        <p>
          New to RBMTutorHire?{' '}
          <Link className="font-semibold text-primary underline" href="/auth/register">
            Create an account
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {apiError !== null ? <LoginAlert error={apiError} email={email} /> : null}

        <FormField id="email" label="Email" error={errors.email?.message}>
          <Input
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            {...register('email')}
          />
        </FormField>

        <FormField id="password" label="Password" error={errors.password?.message}>
          <PasswordInput autoComplete="current-password" {...register('password')} />
        </FormField>

        <div className="flex items-center justify-between gap-3">
          <Link
            className="text-sm font-semibold text-primary underline"
            href="/auth/forgot-password"
          >
            Forgot password?
          </Link>
        </div>

        <Button className="w-full" size="lg" type="submit" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthCard>
  );
}

function LoginAlert({ error, email }: { error: ApiError; email: string }) {
  if (error.code === 'EMAIL_NOT_VERIFIED') {
    return (
      <Alert variant="warning" title="Verify your email first">
        <p>
          Open the verification link we emailed you, or{' '}
          <Link
            className="font-semibold underline"
            href={`/auth/verify-email?email=${encodeURIComponent(email)}`}
          >
            request a new link
          </Link>
          .
        </p>
      </Alert>
    );
  }

  if (error.code === 'ACCOUNT_LOCKED') {
    return (
      <Alert variant="warning" title="Account temporarily locked">
        Too many failed attempts. Try again
        {error.retryAfterSeconds === undefined
          ? ' later.'
          : ` in ${Math.ceil(error.retryAfterSeconds / 60)} minute${error.retryAfterSeconds >= 120 ? 's' : ''}.`}
      </Alert>
    );
  }

  if (error.code === 'ACCOUNT_SUSPENDED') {
    return (
      <Alert variant="error" title="Account suspended">
        Contact RBMTutorHire support if you think this is a mistake.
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

  if (error.code === 'INVALID_CREDENTIALS') {
    return <Alert variant="error">Email or password is incorrect.</Alert>;
  }

  return (
    <Alert variant="error" title="Could not sign in">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoader label="Preparing sign in" />}>
      <LoginForm />
    </Suspense>
  );
}
