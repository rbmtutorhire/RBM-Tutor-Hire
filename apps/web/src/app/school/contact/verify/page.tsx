'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { AuthCard } from '@/components/auth-card';
import { Alert } from '@/components/ui/alert';
import { Logo } from '@/components/ui/logo';
import { PageLoader } from '@/components/ui/page-loader';
import { Spinner } from '@/components/ui/spinner';
import { ApiError, api } from '@/lib/api-client';

function ContactVerifyContent() {
  const params = useSearchParams();
  const token = params.get('token');
  const attempted = useRef(false);
  const [verifying, setVerifying] = useState(token !== null);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (token === null || attempted.current) {
      return;
    }

    attempted.current = true;
    setVerifying(true);

    api.me.school
      .verifyContactEmail({ token })
      .then(() => {
        setVerified(true);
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
  }, [token]);

  if (verifying) {
    return (
      <AuthCard title="Verifying contact email" description="This only takes a moment.">
        <div className="flex items-center gap-3 text-sm text-ink-secondary">
          <Spinner /> Checking your link
        </div>
      </AuthCard>
    );
  }

  if (verified) {
    return (
      <AuthCard
        title="Contact email verified"
        description="The school contact email is confirmed. You can close this tab."
        footer={
          <p>
            Return to{' '}
            <Link
              className="font-semibold text-primary underline"
              href="/onboarding/school/contact"
            >
              school onboarding
            </Link>{' '}
            to continue.
          </p>
        }
      >
        <Alert variant="success" title="Verified">
          Sign in to the school account to submit the profile for verification.
        </Alert>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={token === null ? 'Verification link missing' : 'This link did not work'}
      description={
        token === null
          ? 'Open the link from the verification email, or request a new one from the school profile.'
          : 'Verification links expire after 24 hours and can be used once.'
      }
      footer={
        <p>
          <Link className="font-semibold text-primary underline" href="/auth/login">
            Sign in
          </Link>{' '}
          to request a new link.
        </p>
      }
    >
      {error === null ? (
        <Alert variant="warning" title="Let us try that again">
          Request a new verification email from the school profile.
        </Alert>
      ) : error.code === 'AUTH_TOKEN_EXPIRED' ? (
        <Alert variant="warning" title="Link expired">
          Request a new verification email from the school profile.
        </Alert>
      ) : error.code === 'AUTH_TOKEN_INVALID' ? (
        <Alert variant="warning" title="Link already used or invalid">
          Request a new verification email from the school profile.
        </Alert>
      ) : (
        <Alert variant="error" title="Verification failed">
          <p>{error.message}</p>
          {error.requestId !== undefined ? (
            <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
          ) : null}
        </Alert>
      )}
    </AuthCard>
  );
}

export default function SchoolContactVerifyPage() {
  return (
    <div className="school-app school-ambient min-h-dvh bg-canvas">
      <header className="school-topbar border-b">
        <div className="mx-auto flex w-full max-w-[68rem] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo href="/auth/login" />
          <span className="text-xs font-medium text-ink-muted">School contact verification</span>
        </div>
      </header>
      <main className="flex justify-center px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
        <div className="w-full max-w-lg">
          <Suspense
            fallback={
              <div className="rounded-card border border-line bg-surface p-6">
                <PageLoader label="Preparing contact verification" />
              </div>
            }
          >
            <ContactVerifyContent />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
