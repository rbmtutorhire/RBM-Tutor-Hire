'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { forgotPasswordFormSchema, type ForgotPasswordFormValues } from '@/lib/auth-schemas';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: { email: '' },
  });

  async function onSubmit(values: ForgotPasswordFormValues): Promise<void> {
    setApiError(null);

    try {
      await api.auth.forgotPassword(values);
      setSent(true);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not send the reset email. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.email !== undefined) {
        setError('email', { type: 'server', message: fields.email });
      }
    }
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Enter your account email and we will send a reset link if the account exists."
      footer={
        <p>
          Remembered it?{' '}
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <Alert variant="success" title="Check your inbox">
            If an account exists for that email, a password reset link is on its way. The link
            expires after one hour.
          </Alert>
          <Link className="text-sm font-semibold text-primary underline" href="/auth/login">
            Return to sign in
          </Link>
        </div>
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
          {apiError !== null ? (
            <Alert variant="error" title="Could not send the reset email">
              <p>
                {apiError.code === 'RATE_LIMITED'
                  ? 'Too many requests. Wait a few minutes and try again.'
                  : apiError.message}
              </p>
            </Alert>
          ) : null}

          <FormField id="email" label="Email" error={errors.email?.message}>
            <Input
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              {...register('email')}
            />
          </FormField>

          <Button className="w-full" size="lg" type="submit" loading={isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
