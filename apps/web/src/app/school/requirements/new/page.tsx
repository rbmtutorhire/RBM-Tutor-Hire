'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { RequirementForm } from '@/components/requirements/requirement-form';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
import { Alert } from '@/components/ui/alert';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';

function NewRequirementContent() {
  const router = useRouter();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });

  if (meQuery.isLoading) {
    return <PageLoader label="Loading your school" />;
  }

  if (meQuery.isError) {
    return (
      <Alert variant="error" title="Could not load your school">
        Refresh the page and try again.
      </Alert>
    );
  }

  const school = meQuery.data?.school;

  if (school === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team before posting a requirement.
      </Alert>
    );
  }

  const verified = school.onboarding_version === 1 || school.approval_status === 'approved';
  const blocked = school.is_active === false;
  const canPublish = !blocked && verified;

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
          href="/school/requirements"
        >
          Back to requirements
        </Link>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">School</p>
        <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
          Post a requirement
        </h1>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          Tell the admin team exactly who you need. Save it as a draft while verification is
          pending; publish after the school is approved.
        </p>
      </header>

      <SchoolStatusBanner school={school} />

      {blocked ? (
        <Alert variant="error" title="Posting is unavailable">
          A blocked school keeps read access, but creating a requirement is refused. Contact the
          admin team.
        </Alert>
      ) : (
        <RequirementForm
          mode="create"
          defaultPincode={school.pincode}
          defaultAddress={school.address}
          canPublish={canPublish}
          publishDisabledReason={
            verified
              ? undefined
              : `Publishing unlocks after the school is approved. Current status: ${school.approval_status}.`
          }
          submitLabel="Save requirement"
          cancelHref="/school/requirements"
          onSubmit={async (input) => {
            const result = await api.requirements.create(input);
            router.push(`/school/requirements?created=${result.status}`);
          }}
        />
      )}
    </div>
  );
}

export default function NewSchoolRequirementPage() {
  return (
    <RoleGuard role="school">
      <AppShell>
        <NewRequirementContent />
      </AppShell>
    </RoleGuard>
  );
}
