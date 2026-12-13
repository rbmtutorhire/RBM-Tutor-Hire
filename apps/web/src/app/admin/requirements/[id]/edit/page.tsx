'use client';

import type { RequirementStatus } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { RequirementForm } from '@/components/requirements/requirement-form';
import { RequirementStatusBadge } from '@/components/requirements/requirement-status-badge';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api } from '@/lib/api-client';
import { formatDistrictState, useLocationNames } from '@/lib/locations';

const statuses: { value: RequirementStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'closed', label: 'Closed' },
];

function AdminEditRequirementContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const { stateNameById } = useLocationNames();

  const requirementQuery = useQuery({
    queryKey: ['requirements', params.id],
    queryFn: () => api.requirements.get(params.id),
  });
  const schoolsQuery = useQuery({
    queryKey: ['admin', 'schools', 'names'],
    queryFn: () => api.admin.schools.list({ page: 1, limit: 200 }),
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

  if (requirementQuery.isLoading) {
    return <PageLoader label="Loading requirement" />;
  }

  if (requirementQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the requirement">
        It may have been removed. Return to{' '}
        <Link className="underline" href="/admin/requirements">
          the requirement list
        </Link>
        .
      </Alert>
    );
  }

  const requirement = requirementQuery.data;

  if (requirement === undefined) {
    return (
      <Alert variant="error" title="Requirement not found">
        Return to the requirement list and pick another record.
      </Alert>
    );
  }

  const schoolName =
    (schoolsQuery.data?.items ?? []).find((school) => school.school_id === requirement.school_id)
      ?.name ?? requirement.school_id;
  const closed = requirement.status === 'closed';

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
          href="/admin/requirements"
        >
          Back to requirements
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
            {requirement.title ?? 'Untitled requirement'}
          </h1>
          <RequirementStatusBadge status={requirement.status} />
        </div>
        <p className="text-base text-ink-secondary">
          {schoolName} · {requirement.subject.name} · {requirement.class.name} ·{' '}
          {formatDistrictState(
            requirement.district.name,
            stateNameById.get(requirement.district.state_id),
          )}
        </p>
      </header>

      {statusMutation.isError ? (
        <Alert variant="error" title="Could not change the status">
          {statusMutation.error instanceof Error ? statusMutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <RequirementForm
        mode="edit"
        initial={requirement}
        disabled={closed}
        disabledReason="A closed requirement cannot be updated. Reopen it below to edit."
        submitLabel="Save changes"
        cancelHref="/admin/requirements"
        onSubmit={async (input) => {
          await api.requirements.update(requirement.id, input);
          router.push('/admin/requirements');
        }}
      />

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Status</h2>
          <p className="text-sm text-ink-secondary">
            Admin may move a requirement to any status. Closing stops new sourcing without removing
            pipeline rows.
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Select
            aria-label="Requirement status"
            className="max-w-48"
            value={requirement.status}
            disabled={statusMutation.isPending}
            onChange={(event) => statusMutation.mutate(event.target.value as RequirementStatus)}
          >
            {statuses.map((item) => (
              <option key={item.value} value={item.value}>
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

export default function AdminEditRequirementPage() {
  return (
    <RoleGuard role="admin">
      <AppShell>
        <AdminEditRequirementContent />
      </AppShell>
    </RoleGuard>
  );
}
