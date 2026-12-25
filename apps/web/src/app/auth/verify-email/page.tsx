'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { Spinner } from '@/components/ui/spinner';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import {
  resendVerificationFormSchema,
  type ResendVerificationFormValues,
} from '@/lib/auth-schemas';
import { roleHome, safeNextPath } from '@/lib/routes';

function VerifyEmailContent() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token');
  const emailParam = params.get('email');
  const { verifyEmail } = useAuth();
  const attempted = useRef(false);
  const [verifying, setVerifying] = useState(token !== null);
  const [error, setError] = useState<ApiError | null>(null);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (token === null || attempted.current) {
      return;
    }

    attempted.current = true;
    setVerifying(true);

    verifyEmail(token)
      .then(({ next, user }) => {
        setVerified(true);
        router.replace(safeNextPath(next, roleHome(user.role, user.admin)));
      })
      .catch((failure: unknown) => {
        setError(
          failure instanceof ApiError
            ? failure
            : new ApiError('UNKNOWN_ERROR', 0, 'We could not verify this link.'),
        );
      })
      .finally(() => {
        setVerifying(false);
      });
  }, [token, verifyEmail, router]);

  if (verifying) {
    return (
      <AuthCard title="Verifying your email" description="This only takes a moment.">
        <div className="flex items-center gap-3 text-sm text-ink-secondary">
          <Spinner /> Checking your link
        </div>
      </AuthCard>
    );
  }

  if (verified) {
    return (
      <AuthCard title="Email verified" description="Your account is active. Opening your account.">
        <Link className="font-semibold text-primary underline" href="/auth/login">
          Continue to sign in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={token === null ? 'Verify your email' : 'This link did not work'}
      description={
        token === null
          ? 'Enter your email and we will send a new verification link.'
          : 'Verification links expire after 24 hours and can be used once.'
      }
      footer={
        <p>
          Already verified?{' '}
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Sign in
          </Link>
        </p>
      }
    >
      <div className="space-y-5">
        {error !== null ? <VerifyError error={error} /> : null}
        <ResendVerificationForm initialEmail={emailParam ?? ''} />
      </div>
    </AuthCard>
  );
}

function VerifyError({ error }: { error: ApiError }) {
  if (error.code === 'AUTH_TOKEN_EXPIRED') {
    return (
      <Alert variant="warning" title="Link expired">
        Request a new verification link below.
      </Alert>
    );
  }

  if (error.code === 'AUTH_TOKEN_INVALID') {
    return (
      <Alert variant="warning" title="Link already used or invalid">
        Request a new verification link below.
      </Alert>
    );
  }

  return (
    <Alert variant="error" title="Verification failed">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}

function ResendVerificationForm({ initialEmail }: { initialEmail: string }) {
  const [sent, setSent] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ResendVerificationFormValues>({
    resolver: zodResolver(resendVerificationFormSchema),
    defaultValues: { email: initialEmail },
  });

  useEffect(() => {
    if (initialEmail.length > 0) {
      return;
    }

    const pending = window.sessionStorage.getItem('rbm.pendingEmail');
    if (pending !== null) {
      setValue('email', pending);
    }
  }, [initialEmail, setValue]);

  async function onSubmit(values: ResendVerificationFormValues): Promise<void> {
    setApiError(null);
    setSent(false);

    try {
      await api.auth.resendVerification(values);
      setSent(true);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not send the email. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.email !== undefined) {
        setError('email', { type: 'server', message: fields.email });
      }
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
      {sent ? (
        <Alert variant="success" title="Check your inbox">
          If that email needs verification, a new link is on its way.
        </Alert>
      ) : null}

      {apiError !== null ? (
        <Alert variant="error" title="Could not send the email">
          <p>{apiError.message}</p>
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

      <Button className="w-full" type="submit" loading={isSubmitting}>
        Send verification link
      </Button>
    </form>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<PageLoader label="Preparing email verification" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
