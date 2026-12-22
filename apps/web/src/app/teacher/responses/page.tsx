'use client';

import type { TeacherRequest } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState, type KeyboardEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { TeacherRequestCard } from '@/components/requests/teacher-request-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/utils';

type ResponseTab = 'all' | 'interested' | 'not_interested' | 'waiting' | 'later';

const tabs: { value: ResponseTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'interested', label: 'Interested' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'later', label: 'Later' },
];

const emptyCopy: Record<ResponseTab, { title: string; description: string }> = {
  all: {
    title: 'No teaching requests yet',
    description: 'Requests shared with you will appear here.',
  },
  interested: {
    title: 'No interested responses yet',
    description: 'Choose YES on a waiting request to track it here.',
  },
  not_interested: {
    title: 'No not-interested responses',
    description: 'Requests you decline with NO will be tracked here.',
  },
  waiting: {
    title: 'No requests waiting for your reply',
    description: 'New requests appear here with a 48-hour reply window.',
  },
  later: {
    title: 'No later-stage requests',
    description: 'Requests in progress or closed will appear here.',
  },
};

function responseTabOf(request: TeacherRequest): Exclude<ResponseTab, 'all'> {
  if (request.status === 'sent') return 'waiting';
  if (request.status === 'interested') return 'interested';
  if (request.status === 'rejected' && request.rejection.reason_source === 'teacher') {
    return 'not_interested';
  }
  return 'later';
}

function TeacherResponsesContent() {
  const [activeTab, setActiveTab] = useState<ResponseTab>('all');
  const requestsQuery = useQuery({
    queryKey: ['teacher', 'requests'],
    queryFn: () => api.teacher.requests.list(),
  });

  const visibleRequests = (requestsQuery.data?.items ?? []).filter(
    (request) => request.status !== 'sourced',
  );
  const counts: Record<ResponseTab, number> = {
    all: visibleRequests.length,
    interested: 0,
    not_interested: 0,
    waiting: 0,
    later: 0,
  };
  for (const request of visibleRequests) {
    counts[responseTabOf(request)] += 1;
  }

  const filteredRequests =
    activeTab === 'all'
      ? visibleRequests
      : visibleRequests.filter((request) => responseTabOf(request) === activeTab);
  const activeLabel = tabs.find((tab) => tab.value === activeTab)?.label ?? 'All';
  const empty = emptyCopy[activeTab];

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab === undefined) return;
    setActiveTab(nextTab.value);
    window.requestAnimationFrame(() => {
      document.getElementById(`response-tab-${nextTab.value}`)?.focus();
    });
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <header className="space-y-3">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
            Teacher
          </p>
          <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-primary">
            My responses
          </h1>
          <p className="text-base leading-7 text-ink-secondary">
            Track what you answered and where each request stands now.
          </p>
        </header>

        {requestsQuery.isLoading ? <PageLoader label="Loading your responses" /> : null}

        {requestsQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load your responses">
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

        {requestsQuery.isSuccess ? (
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Response filters"
              className="flex flex-wrap items-center gap-x-1 border-b border-line"
            >
              {tabs.map((tab, index) => {
                const selected = activeTab === tab.value;
                return (
                  <button
                    key={tab.value}
                    id={`response-tab-${tab.value}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls="response-tab-panel"
                    tabIndex={selected ? 0 : -1}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors',
                      selected
                        ? 'border-accent text-primary'
                        : 'border-transparent text-ink-secondary hover:text-ink',
                    )}
                    onClick={() => setActiveTab(tab.value)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    {tab.label}
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
                        selected
                          ? 'bg-primary-soft text-primary'
                          : 'bg-subtle text-ink-secondary',
                      )}
                    >
                      {counts[tab.value]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              id="response-tab-panel"
              role="tabpanel"
              aria-labelledby={`response-tab-${activeTab}`}
              className="space-y-4"
            >
              {activeTab !== 'all' ? (
                <p className="text-sm text-ink-secondary">
                  Filtered by {activeLabel}: showing {filteredRequests.length} of{' '}
                  {visibleRequests.length} request{visibleRequests.length === 1 ? '' : 's'}.
                </p>
              ) : null}

              {filteredRequests.length === 0 ? (
                <Alert variant="info" title={empty.title}>
                  {empty.description}
                </Alert>
              ) : (
                <div className="grid gap-4">
                  {filteredRequests.map((request) => (
                    <TeacherRequestCard
                      key={request.id}
                      request={request}
                      showRespondedAt
                      onExpired={() => void requestsQuery.refetch()}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function TeacherResponsesPage() {
  return (
    <RoleGuard role="teacher">
      <TeacherResponsesContent />
    </RoleGuard>
  );
}
