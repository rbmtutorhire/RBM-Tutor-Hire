'use client';

import { useQuery } from '@tanstack/react-query';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { TeacherRequestCard } from '@/components/requests/teacher-request-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  awaitingReplyRequests,
  unansweredClosedRequests,
  visibleTeacherRequests,
} from '@/lib/teacher-request-lists';

function TeacherRequestsContent() {
  const requestsQuery = useQuery({
    queryKey: ['teacher', 'requests'],
    queryFn: () => api.teacher.requests.list(),
  });

  const visibleRequests = visibleTeacherRequests(requestsQuery.data?.items);
  const awaitingRequests = awaitingReplyRequests(visibleRequests);
  const closedRequests = unansweredClosedRequests(visibleRequests);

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
            Requests waiting for your reply appear here. Reply YES or NO before the 48-hour
            deadline, then track them in Responses.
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

        {requestsQuery.isSuccess && visibleRequests.length === 0 ? (
          <Alert variant="info" title="No teaching requests yet">
            Requests waiting for your reply or closed before a reply will appear here.
          </Alert>
        ) : null}

        {requestsQuery.isSuccess && visibleRequests.length > 0 && awaitingRequests.length === 0 ? (
          <Alert variant="info" title="No requests waiting for your reply">
            New requests will appear here with a 48-hour reply window. Requests you answered are in
            Responses.
          </Alert>
        ) : null}

        {awaitingRequests.length > 0 ? (
          <section aria-labelledby="teacher-requests-awaiting" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="teacher-requests-awaiting"
                className="font-serif text-2xl font-semibold text-primary"
              >
                Waiting for your reply
              </h2>
              <span className="rounded-full border border-line/70 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                {awaitingRequests.length} waiting
              </span>
            </div>
            <div className="grid gap-4">
              {awaitingRequests.map((request) => (
                <TeacherRequestCard
                  key={request.id}
                  request={request}
                  variant="inbox"
                  headingLevel={3}
                  onExpired={() => void requestsQuery.refetch()}
                />
              ))}
            </div>
          </section>
        ) : null}

        {closedRequests.length > 0 ? (
          <section aria-labelledby="teacher-requests-closed" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="teacher-requests-closed"
                className="font-serif text-2xl font-semibold text-primary"
              >
                Closed without a reply
              </h2>
              <span className="rounded-full border border-line/70 bg-surface/70 px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                {closedRequests.length} closed
              </span>
            </div>
            <p className="text-sm leading-6 text-ink-secondary">
              These requests closed before you replied. They are read-only; open one to see its
              details.
            </p>
            <div className="grid gap-4">
              {closedRequests.map((request) => (
                <TeacherRequestCard
                  key={request.id}
                  request={request}
                  variant="closed"
                  headingLevel={3}
                  onExpired={() => void requestsQuery.refetch()}
                />
              ))}
            </div>
          </section>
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
