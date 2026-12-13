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
import { inviteFormSchema, type InviteFormValues } from '@/lib/auth-schemas';

function InviteContent() {
  const params = useSearchParams();
  const token = params.get('token');
  const [email, setEmail] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteFormSchema),
    defaultValues: { password: '', confirm_password: '' },
  });

  async function onSubmit(values: InviteFormValues): Promise<void> {
    if (token === null) {
      return;
    }

    setApiError(null);

    try {
      const result = await api.auth.acceptInvite({ token, password: values.password });
      setEmail(result.email);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not accept the invite. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.password !== undefined) {
        setError('password', { type: 'server', message: fields.password });
      }
    }
  }

  if (token === null) {
    return (
      <AuthCard
        title="Invite link missing"
        description="Open the invite link from your email, or ask an administrator for a new invite."
        footer={
          <p>
            <Link className="font-semibold text-primary underline" href="/auth/login">
              Back to sign in
            </Link>
          </p>
        }
      >
        <p className="text-sm text-ink-secondary">
          Admin accounts are invite-only. There is no self-service admin registration.
        </p>
      </AuthCard>
    );
  }

  if (email !== null) {
    return (
      <AuthCard
        title="Admin account ready"
        description={`The admin account for ${email} is active. Sign in with your new password.`}
      >
        <Link className="font-semibold text-primary underline" href="/auth/login">
          Sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Accept admin invite"
      description="Set a password for your invited admin account."
      footer={
        <p>
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {apiError !== null ? <InviteAlert error={apiError} /> : null}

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

        <Button className="w-full" size="lg" type="submit" loading={isSubmitting}>
          Set password and activate
        </Button>
      </form>
    </AuthCard>
  );
}

function InviteAlert({ error }: { error: ApiError }) {
  if (error.code === 'AUTH_TOKEN_EXPIRED') {
    return (
      <Alert variant="warning" title="Invite expired">
        Ask an administrator to send a new invite.
      </Alert>
    );
  }

  if (error.code === 'AUTH_TOKEN_INVALID') {
    return (
      <Alert variant="warning" title="Invite already used or invalid">
        Ask an administrator to send a new invite.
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
    <Alert variant="error" title="Could not accept the invite">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<PageLoader label="Preparing your invite" />}>
      <InviteContent />
    </Suspense>
  );
}
