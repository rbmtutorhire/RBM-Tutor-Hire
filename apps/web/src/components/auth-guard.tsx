'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { api } from '@/lib/api-client';
import { roleHome } from '@/lib/routes';
import { isOnboardingExempt } from '@/lib/onboarding-gate';

interface GuardProps {
  children: ReactNode;
}

export function AuthGuard({ children }: GuardProps) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unauthenticated') {
      const next = encodeURIComponent(pathname);
      router.replace(`/auth/login?next=${next}`);
    }
  }, [status, pathname, router]);

  if (status === 'loading') {
    return <PageLoader />;
  }

  if (status === 'unauthenticated' || user === null) {
    return <PageLoader label="Redirecting to sign in" />;
  }

  return <>{children}</>;
}

interface RoleGuardProps extends GuardProps {
  role: 'teacher' | 'school' | 'admin';
}

export function RoleGuard({ role, children }: RoleGuardProps) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const snackbar = useSnackbar();
  const gateNoticeRef = useRef(false);
  const gateApplies = role !== 'admin' && !isOnboardingExempt(role, pathname);
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.me.get,
    enabled: status === 'authenticated' && user !== null && user.role === role && gateApplies,
  });

  const submitted =
    meQuery.data === undefined
      ? undefined
      : role === 'teacher'
        ? (meQuery.data.teacher?.submitted_for_review_at ?? null) !== null
        : role === 'school'
          ? (meQuery.data.school?.submitted_at ?? null) !== null
          : true;
  const onboardingUrl =
    role === 'teacher'
      ? '/onboarding/teacher'
      : role === 'school' && meQuery.data?.school?.onboarding_version === 1
        ? '/school/profile'
        : '/onboarding/school';

  useEffect(() => {
    if (status === 'unauthenticated') {
      const next = encodeURIComponent(pathname);
      router.replace(`/auth/login?next=${next}`);
      return;
    }

    if (status === 'authenticated' && user !== null && user.role !== role) {
      router.replace(roleHome(user.role));
      return;
    }

    if (status === 'authenticated' && gateApplies && submitted === false) {
      if (!gateNoticeRef.current) {
        gateNoticeRef.current = true;
        snackbar.warning(
          'Finish onboarding first',
          role === 'school'
            ? 'Submit your school profile before opening other pages.'
            : 'Submit your profile before opening other pages.',
        );
      }

      router.replace(onboardingUrl);
    }
  }, [status, user, role, pathname, router, gateApplies, submitted, onboardingUrl, snackbar]);

  if (status === 'loading') {
    return <PageLoader />;
  }

  if (status === 'unauthenticated' || user === null || user.role !== role) {
    return <PageLoader label="Checking your access" />;
  }

  if (gateApplies && meQuery.isPending) {
    return <PageLoader label="Checking onboarding status" />;
  }

  if (gateApplies && meQuery.isError) {
    return (
      <Alert variant="error" title="Could not verify onboarding">
        Refresh the page and try again.
      </Alert>
    );
  }

  if (gateApplies && submitted === false) {
    return <PageLoader label="Redirecting to onboarding" />;
  }

  return <>{children}</>;
}
