'use client';

import { useQuery } from '@tanstack/react-query';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { TeacherRequestCard } from '@/components/requests/teacher-request-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';

function TeacherRequestsContent() {
  const requestsQuery = useQuery({
    queryKey: ['teacher', 'requests'],
    queryFn: () => api.teacher.requests.list(),
  });

  const items = (requestsQuery.data?.items ?? []).filter((request) => request.status !== 'sourced');

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Teacher
          </p>
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-primary">
            Teaching requests
          </h1>
          <p className="text-base leading-7 text-ink-secondary">
            Requests sent to you appear here. Reply YES or NO before the 48-hour deadline.
          </p>
        </header>

        {requestsQuery.isLoading ? <PageLoader label="Loading teaching requests" /> : null}

        {requestsQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load teaching requests">
              Check your connection and try again.
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void requestsQuery.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : null}

        {requestsQuery.isSuccess && items.length === 0 ? (
          <Alert variant="info" title="No teaching requests yet">
            When a requirement is shared with you, it will appear here with a 48-hour reply window.
          </Alert>
        ) : null}

        {requestsQuery.isSuccess && items.length > 0 ? (
          <div className="grid gap-4">
            {items.map((request) => (
              <TeacherRequestCard
                key={request.id}
                request={request}
                onExpired={() => void requestsQuery.refetch()}
              />
            ))}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function TeacherRequestsPage() {
  return (
    <RoleGuard role="teacher">
      <TeacherRequestsContent />
    </RoleGuard>
  );
}
