'use client';

import type { RequirementStatus } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { RequirementForm } from '@/components/requirements/requirement-form';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';

const statuses: { value: RequirementStatus; label: string }[] = [
  { value: 'draft', label: 'Draft (private)' },
  { value: 'open', label: 'Open (published)' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'closed', label: 'Closed' },
];

function EditRequirementContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const { stateNameById } = useLocationNames();

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const requirementQuery = useQuery({
    queryKey: ['requirements', params.id],
    queryFn: () => api.requirements.get(params.id),
  });

  const statusMutation = useMutation({
    mutationFn: (next: RequirementStatus) => api.requirements.status(params.id, { status: next }),
    onSuccess: async (requirement) => {
      snackbar.success(
        requirement.title ?? 'Requirement updated',
        `Marked ${requirement.status.replace('_', ' ')}.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['requirements'] });
    },
  });

  if (meQuery.isLoading || requirementQuery.isLoading) {
    return <PageLoader label="Loading requirement" />;
  }

  if (requirementQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the requirement">
        It may have been removed, or you may not have access. Return to{' '}
        <Link className="underline" href="/school/requirements">
          your requirements
        </Link>
        .
      </Alert>
    );
  }

  const school = meQuery.data?.school;
  const requirement = requirementQuery.data;

  if (school === undefined || requirement === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team before editing a requirement.
      </Alert>
    );
  }

  const blocked = school.is_active === false;
  const closed = requirement.status === 'closed';
  const verified = school.onboarding_version === 1 || school.approval_status === 'approved';
  const canPublish = !blocked && verified;
  const publishedWithoutApproval = requirement.status === 'open' && !verified;

  return (
    <div className="space-y-7">
      <header className="space-y-3">
        <Link
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          href="/school/requirements"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to requirements
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            {requirement.title ?? 'Untitled requirement'}
          </h1>
          <RequirementStatusBadge status={requirement.status} />
        </div>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          {requirement.subject.name} · {requirement.class.name} ·{' '}
          {formatDistrictState(
            requirement.district.name,
            stateNameById.get(requirement.district.state_id),
          )}
        </p>
      </header>

      <SchoolStatusCard school={school} />

      {statusMutation.isError ? (
        <Alert variant="error" title="Could not change the status">
          {statusMutation.error instanceof Error ? statusMutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      {publishedWithoutApproval ? (
        <Alert variant="warning" title="Published requirement locked">
          This requirement is published, but the school is not approved. Save it as a draft below to
          edit it while review is pending.
        </Alert>
      ) : null}

      <Card>
        <CardContent>
          <RequirementForm
            mode="edit"
            initial={requirement}
            disabled={blocked || closed || publishedWithoutApproval}
            disabledReason={
              blocked
                ? 'A blocked school cannot update requirements.'
                : publishedWithoutApproval
                  ? 'Publishing requires an approved school. Set the status to draft below to edit it while review is pending.'
                  : 'A closed requirement cannot be updated. Reopen it below to edit.'
            }
            canPublish={canPublish}
            submitLabel="Save changes"
            cancelHref="/school/requirements"
            onSubmit={async (input) => {
              await api.requirements.update(requirement.id, input);
              router.push('/school/requirements');
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Status</h2>
          <p className="text-sm text-ink-secondary">
            Drafts are private. Publishing makes the requirement visible to the admin team; it
            requires an approved school. Closing stops new sourcing and keeps existing pipeline
            rows.
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <Select
            aria-label="Requirement status"
            className="max-w-56"
            value={requirement.status}
            disabled={blocked || statusMutation.isPending}
            onChange={(event) => statusMutation.mutate(event.target.value as RequirementStatus)}
          >
            {statuses.map((item) => (
              <option
                key={item.value}
                value={item.value}
                disabled={item.value === 'open' && !canPublish}
              >
                {item.label}
              </option>
            ))}
          </Select>
          <p className="text-sm text-ink-secondary">Source count: {requirement.source_count}</p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function EditSchoolRequirementPage() {
  return (
    <RoleGuard role="school">
      <AppShell>
        <EditRequirementContent />
      </AppShell>
    </RoleGuard>
  );
}
