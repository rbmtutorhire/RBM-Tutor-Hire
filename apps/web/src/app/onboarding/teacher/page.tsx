'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { RoleGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { teacherOnboardingPath, teacherOnboardingProgress } from '@/lib/teacher-onboarding';

function TeacherOnboardingEntry() {
  const { user } = useAuth();
  const router = useRouter();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const documentsQuery = useQuery({
    queryKey: ['teacher', 'documents'],
    queryFn: api.teacher.documents.list,
    enabled: meQuery.data?.teacher !== undefined,
  });
  const agreementQuery = useQuery({
    queryKey: ['teacher', 'agreement'],
    queryFn: api.teacher.agreement.current,
    enabled: meQuery.data?.teacher !== undefined,
  });
  const teacher = meQuery.data?.teacher;

  useEffect(() => {
    if (
      teacher === undefined ||
      documentsQuery.data === undefined ||
      agreementQuery.data === undefined
    ) {
      return;
    }

    const progress = teacherOnboardingProgress({
      teacher,
      mobileVerified: user?.whatsapp_verified === true,
      documents: documentsQuery.data.items,
      agreementAccepted: agreementQuery.data.accepted,
    });

    router.replace(teacherOnboardingPath(progress.resumeStep));
  }, [agreementQuery.data, documentsQuery.data, router, teacher, user?.whatsapp_verified]);

  if (meQuery.isLoading || documentsQuery.isLoading || agreementQuery.isLoading) {
    return <PageLoader label="Opening your onboarding" />;
  }

  if (meQuery.isError || documentsQuery.isError || agreementQuery.isError) {
    return (
      <Alert variant="error" title="Could not open your onboarding">
        Refresh the page and try again.
      </Alert>
    );
  }

  if (teacher === undefined) {
    return (
      <Alert variant="error" title="Teacher profile not found">
        Sign out and contact support if this continues.
      </Alert>
    );
  }

  return <PageLoader label="Opening your onboarding" />;
}

export default function TeacherOnboardingPage() {
  return (
    <RoleGuard role="teacher">
      <TeacherOnboardingEntry />
    </RoleGuard>
  );
}
