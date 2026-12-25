'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import {
  useOnboardingNavigationGuard,
  useOnboardingSaveExit,
} from '@/components/onboarding/save-exit';
import { OnboardingStepActions } from '@/components/onboarding/step-actions';
import { SchoolSubmitPanel } from '@/components/school/school-submit-panel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { schoolOnboardingPath } from '@/lib/school-onboarding';

function humanize(value: string | null): string {
  if (value === null || value.length === 0) {
    return 'Not set';
  }

  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{value}</dd>
    </div>
  );
}

function SummaryCard({
  title,
  description,
  onEdit,
  children,
}: {
  title: string;
  description: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <p className="text-sm text-ink-secondary">{description}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 shrink-0"
            onClick={onEdit}
          >
            Edit
          </Button>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function VerifiedText({ verified }: { verified: boolean }) {
  return (
    <span
      className={
        verified
          ? 'ml-2 text-xs font-semibold text-success'
          : 'ml-2 text-xs font-semibold text-warning'
      }
    >
      {verified ? 'Verified' : 'Not verified'}
    </span>
  );
}

export function ReviewStep({ school }: { school: SchoolSummary }) {
  const { navigate } = useOnboardingNavigationGuard();
  const documentsQuery = useQuery({
    queryKey: ['school', 'documents'],
    queryFn: () => api.me.school.documents.list(),
  });
  const documentCount = documentsQuery.data?.items.length ?? 0;
  const verifiedFlow = school.onboarding_version === 2;

  useOnboardingSaveExit(async () => {
    navigate('/school', { force: true });
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <SummaryCard
          title="School identity"
          description="Legal name, type and board."
          onEdit={() => navigate(schoolOnboardingPath('identity'))}
        >
          <dl className="space-y-4">
            <Detail label="School" value={school.name} />
            <Detail label="School type" value={humanize(school.school_type)} />
            <Detail label="Board" value={school.board ?? 'Not set'} />
            <Detail label="Website" value={school.website ?? 'Not set'} />
            <Detail
              label="Established year"
              value={school.established_year > 0 ? school.established_year : 'Not set'}
            />
          </dl>
        </SummaryCard>

        <SummaryCard
          title="Location"
          description="Address and district used for matching."
          onEdit={() => navigate(schoolOnboardingPath('location'))}
        >
          <dl className="space-y-4">
            <Detail label="Address" value={school.address ?? 'Not set'} />
            <Detail label="Pincode" value={school.pincode ?? 'Not set'} />
            <Detail label="District" value={school.district_id === null ? 'Not set' : 'Selected'} />
          </dl>
        </SummaryCard>

        <SummaryCard
          title="Authorized contact"
          description="The people and channels the admin team can verify."
          onEdit={() => navigate(schoolOnboardingPath('contact'))}
        >
          <dl className="space-y-4">
            <Detail label="Contact person" value={school.contact_person ?? 'Not set'} />
            <Detail
              label="Phone"
              value={
                <>
                  {school.phone ?? 'Not set'}
                  {verifiedFlow ? <VerifiedText verified={school.contact_phone_verified} /> : null}
                </>
              }
            />
            <Detail
              label="Email"
              value={
                <>
                  {school.email ?? 'Not set'}
                  {verifiedFlow ? <VerifiedText verified={school.contact_email_verified} /> : null}
                </>
              }
            />
          </dl>
        </SummaryCard>

        <SummaryCard
          title="Documents"
          description="Optional evidence for the admin team."
          onEdit={() => navigate(schoolOnboardingPath('documents'))}
        >
          <p className="text-sm text-ink-secondary">
            {documentCount === 0
              ? 'No documents uploaded. You can submit without them or add them later.'
              : `${documentCount} document${documentCount === 1 ? '' : 's'} uploaded. You can still replace or remove them.`}
          </p>
        </SummaryCard>
      </div>

      <SchoolSubmitPanel school={school} />

      <OnboardingStepActions previousHref={schoolOnboardingPath('documents')} />
    </div>
  );
}
