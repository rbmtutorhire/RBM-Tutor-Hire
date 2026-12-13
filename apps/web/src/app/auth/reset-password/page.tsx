'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { PageLoader } from '@/components/ui/page-loader';
import { PasswordInput } from '@/components/ui/password-input';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { resetPasswordFormSchema, type ResetPasswordFormValues } from '@/lib/auth-schemas';

function ResetPasswordContent() {
  const params = useSearchParams();
  const token = params.get('token');
  const [done, setDone] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { new_password: '', confirm_password: '' },
  });

  async function onSubmit(values: ResetPasswordFormValues): Promise<void> {
    if (token === null) {
      return;
    }

    setApiError(null);

    try {
      await api.auth.resetPassword({ token, new_password: values.new_password });
      setDone(true);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not reset the password. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.new_password !== undefined) {
        setError('new_password', { type: 'server', message: fields.new_password });
      }
    }
  }

  if (token === null) {
    return (
      <AuthCard
        title="Reset link missing"
        description="Open the reset link from your email, or request a new one."
        footer={
          <p>
            <Link className="font-semibold text-primary underline" href="/auth/login">
              Back to sign in
            </Link>
          </p>
        }
      >
        <Link className="font-semibold text-primary underline" href="/auth/forgot-password">
          Request a new reset link
        </Link>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard
        title="Password updated"
        description="All existing sessions were signed out. Use your new password to sign in."
      >
        <Link className="font-semibold text-primary underline" href="/auth/login">
          Sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description="Use at least 8 characters and avoid common passwords."
      footer={
        <p>
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {apiError !== null ? <ResetAlert error={apiError} /> : null}

        <FormField id="new_password" label="New password" error={errors.new_password?.message}>
          <PasswordInput autoComplete="new-password" {...register('new_password')} />
        </FormField>

        <FormField
          id="confirm_password"
          label="Confirm new password"
          error={errors.confirm_password?.message}
        >
          <PasswordInput autoComplete="new-password" {...register('confirm_password')} />
        </FormField>

        <Button className="w-full" size="lg" type="submit" loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </AuthCard>
  );
}

function ResetAlert({ error }: { error: ApiError }) {
  if (error.code === 'AUTH_TOKEN_EXPIRED') {
    return (
      <Alert variant="warning" title="Reset link expired">
        <Link className="font-semibold underline" href="/auth/forgot-password">
          Request a new link
        </Link>
        .
      </Alert>
    );
  }

  if (error.code === 'AUTH_TOKEN_INVALID') {
    return (
      <Alert variant="warning" title="Reset link invalid">
        This link was already used or is not valid.{' '}
        <Link className="font-semibold underline" href="/auth/forgot-password">
          Request a new link
        </Link>
        .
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
    <Alert variant="error" title="Could not update the password">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<PageLoader label="Preparing password reset" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
