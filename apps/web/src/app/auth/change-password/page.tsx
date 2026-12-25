'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { AuthGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { PasswordInput } from '@/components/ui/password-input';
import { ApiError, fieldErrors } from '@/lib/api-client';
import { changePasswordFormSchema, type ChangePasswordFormValues } from '@/lib/auth-schemas';
import { roleHome } from '@/lib/routes';

function ChangePasswordContent() {
  const { changePassword, user } = useAuth();
  const [done, setDone] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const forced = user?.role === 'admin' && user.admin?.must_change_password === true;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { current_password: '', new_password: '', confirm_password: '' },
  });

  async function onSubmit(values: ChangePasswordFormValues): Promise<void> {
    setApiError(null);

    try {
      await changePassword({
        current_password: values.current_password,
        new_password: values.new_password,
      });
      setDone(true);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not change the password. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.current_password !== undefined) {
        setError('current_password', { type: 'server', message: fields.current_password });
      }
      if (fields.new_password !== undefined) {
        setError('new_password', { type: 'server', message: fields.new_password });
      }
    }
  }

  if (done) {
    return (
      <AuthCard
        title={forced ? 'Password updated' : 'Password changed'}
        description="All sessions were signed out. Sign in again with your new password."
      >
        <Link className="font-semibold text-primary underline" href="/auth/login">
          Sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={forced ? 'Set a new password' : 'Change password'}
      description={
        forced
          ? 'Your admin account requires a new password before you can open any admin screen. All sessions will be signed out after this change.'
          : 'Changing your password signs out your other sessions.'
      }
      footer={
        forced ? undefined : (
          <p>
            <Link
              className="font-semibold text-primary underline"
              href={roleHome(user?.role ?? 'teacher', user?.role === 'admin' ? user.admin : undefined)}
            >
              Back to account
            </Link>
          </p>
        )
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {forced ? (
          <Alert variant="warning" title="Password change required">
            Use the temporary password you were given as your current password, then choose a new
            password.
          </Alert>
        ) : null}

        {apiError !== null ? (
          <Alert variant="error" title="Could not change the password">
            <p>
              {apiError.code === 'INVALID_CREDENTIALS'
                ? 'Your current password is incorrect.'
                : apiError.code === 'RATE_LIMITED'
                  ? 'Too many attempts. Wait a few minutes and try again.'
                  : apiError.message}
            </p>
            {apiError.requestId !== undefined ? (
              <p className="mt-1 text-xs">Request ID: {apiError.requestId}</p>
            ) : null}
          </Alert>
        ) : null}

        <FormField
          id="current_password"
          label={forced ? 'Temporary password' : 'Current password'}
          error={errors.current_password?.message}
        >
          <PasswordInput autoComplete="current-password" {...register('current_password')} />
        </FormField>

        <FormField
          id="new_password"
          label="New password"
          hint="At least 8 characters. Avoid common passwords."
          error={errors.new_password?.message}
        >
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
          Change password
        </Button>
      </form>
    </AuthCard>
  );
}

export default function ChangePasswordPage() {
  return (
    <AuthGuard>
      <ChangePasswordContent />
    </AuthGuard>
  );
}
