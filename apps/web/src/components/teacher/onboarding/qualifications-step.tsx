'use client';

import type { MeResponse, TeacherDomainRequest } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, Circle, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import {
  nextTeacherOnboardingStep,
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const next = nextTeacherOnboardingStep('qualifications');
const previous = previousTeacherOnboardingStep('qualifications');
const currentYear = new Date().getFullYear();

interface QualificationDetails {
  specialization: string;
  institute_name: string;
  passing_year: string;
  percentage: string;
}

const emptyDetails: QualificationDetails = {
  specialization: '',
  institute_name: '',
  passing_year: '',
  percentage: '',
};

function isValidYear(value: string): boolean {
  if (value.trim() === '') {
    return false;
  }

  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= currentYear;
}

function isValidPercentage(value: string): boolean {
  if (value.trim() === '') {
    return false;
  }

  const percentage = Number(value);
  return Number.isFinite(percentage) && percentage >= 0 && percentage <= 100;
}

export function QualificationsStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const qualificationsQuery = useQuery({
    queryKey: ['master', 'qualifications'],
    queryFn: api.master.qualifications,
  });
  const teacher = meQuery.data?.teacher;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [details, setDetails] = useState<Record<string, QualificationDetails>>({});
  const [expandedDetailId, setExpandedDetailId] = useState<string | null>(null);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const initializedFor = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (teacher === undefined || initializedFor.current === teacher.teacher_id) {
      return;
    }

    initializedFor.current = teacher.teacher_id;
    const initialDetails: Record<string, QualificationDetails> = {};

    for (const qualification of teacher.qualifications) {
      initialDetails[qualification.id] = {
        specialization: qualification.specialization ?? '',
        institute_name: qualification.institute_name ?? '',
        passing_year: String(qualification.passing_year),
        percentage: String(qualification.percentage),
      };
    }

    setSelectedIds(teacher.qualifications.map((item) => item.id));
    setDetails(initialDetails);
  }, [teacher]);

  const mutation = useMutation({
    mutationFn: api.teacher.updateDomain,
    onSuccess: (data) => {
      queryClient.setQueryData<MeResponse>(['me'], (current) =>
        current === undefined ? current : { ...current, teacher: data },
      );
    },
  });

  useEffect(() => {
    if (mutation.isError) {
      revealFirstError(rootRef.current);
    }
  }, [mutation.isError]);

  function isDetailsComplete(id: string): boolean {
    const value = details[id] ?? emptyDetails;

    return (
      value.specialization.trim().length > 0 &&
      value.institute_name.trim().length > 0 &&
      isValidYear(value.passing_year) &&
      isValidPercentage(value.percentage)
    );
  }

  function buildPayload(): TeacherDomainRequest | null {
    if (
      teacher === undefined ||
      selectedIds.length === 0 ||
      !selectedIds.every((id) => isDetailsComplete(id))
    ) {
      return null;
    }

    return {
      class_subjects: teacher.class_subjects,
      qualifications: selectedIds.map((id) => {
        const value = details[id] ?? emptyDetails;

        return {
          qualification_id: id,
          specialization: value.specialization.trim(),
          institute_name: value.institute_name.trim(),
          passing_year: Number(value.passing_year),
          percentage: Number(value.percentage),
        };
      }),
    };
  }

  function revealFirstIncomplete(): void {
    const firstIncomplete = selectedIds.find((id) => !isDetailsComplete(id));

    if (firstIncomplete !== undefined) {
      setExpandedDetailId(firstIncomplete);
    }

    revealFirstError(rootRef.current);
  }

  async function persist(payload: TeacherDomainRequest, destination: 'next' | 'dashboard') {
    try {
      await mutation.mutateAsync(payload);
    } catch {
      return;
    }

    if (destination === 'dashboard' || next === null) {
      router.push('/teacher');
      return;
    }

    router.push(teacherOnboardingPath(next));
  }

  useOnboardingSaveExit(async () => {
    setAttempted(true);
    const payload = buildPayload();

    if (payload === null) {
      setValidationError(
        'Add the required details for every selected qualification before saving and exiting.',
      );
      revealFirstIncomplete();
      return;
    }

    setValidationError(null);
    await persist(payload, 'dashboard');
  });

  function toggle(id: string): void {
    setValidationError(null);

    if (selectedIds.includes(id)) {
      setSelectedIds((current) => current.filter((value) => value !== id));
      setExpandedDetailId((current) => (current === id ? null : current));
      return;
    }

    setSelectedIds((current) => [...current, id]);
    setDetails((current) => {
      if (current[id] !== undefined) {
        return current;
      }

      const existing = teacher?.qualifications.find((item) => item.id === id);

      return {
        ...current,
        [id]: {
          specialization: existing?.specialization ?? '',
          institute_name: existing?.institute_name ?? '',
          passing_year: existing === undefined ? '' : String(existing.passing_year),
          percentage: existing === undefined ? '' : String(existing.percentage),
        },
      };
    });
    setExpandedDetailId(id);
  }

  function updateDetail(id: string, field: keyof QualificationDetails, value: string): void {
    setValidationError(null);
    setDetails((current) => ({
      ...current,
      [id]: {
        ...(current[id] ?? emptyDetails),
        [field]: value,
      },
    }));
  }

  if (meQuery.isLoading || qualificationsQuery.isLoading) {
    return <PageLoader label="Loading qualifications" />;
  }

  if (
    meQuery.isError ||
    qualificationsQuery.isError ||
    teacher === undefined ||
    qualificationsQuery.data === undefined
  ) {
    return (
      <Alert variant="error" title="Could not load qualifications">
        Refresh the page and try again.
      </Alert>
    );
  }

  const qualifications = qualificationsQuery.data.items;
  const selectedQualifications = qualifications.filter((item) => selectedIds.includes(item.id));
  const categories = new Map<string, typeof qualifications>();

  for (const qualification of qualifications) {
    const category = qualification.category || 'Other';
    categories.set(category, [...(categories.get(category) ?? []), qualification]);
  }

  const query = search.trim().toLowerCase();
  const categoryGroups = [...categories.entries()]
    .map(([category, items]) => {
      const categoryMatches = query.length > 0 && category.toLowerCase().includes(query);
      const matchingItems =
        query.length === 0 || categoryMatches
          ? items
          : items.filter((item) => item.name.toLowerCase().includes(query));

      return { category, items, matchingItems };
    })
    .filter((group) => query.length === 0 || group.matchingItems.length > 0);

  const completeCount = selectedIds.filter((id) => isDetailsComplete(id)).length;
  const incompleteCount = selectedIds.length - completeCount;
  const hint =
    selectedIds.length === 0
      ? 'Select at least one qualification.'
      : incompleteCount > 0
        ? `${incompleteCount} selected ${
            incompleteCount === 1 ? 'qualification needs' : 'qualifications need'
          } details.`
        : 'All selected qualification details are complete.';

  return (
    <div ref={rootRef} className="space-y-6">
      {validationError !== null ? (
        <Alert variant="error" title="Could not save and exit">
          {validationError}
        </Alert>
      ) : null}

      {mutation.isError ? (
        <Alert variant="error" title="Could not save qualifications">
          {mutation.error instanceof Error ? mutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      {attempted && selectedIds.length > 0 && incompleteCount > 0 ? (
        <Alert variant="error" title="Check qualification details">
          Add the required details for every selected qualification before continuing.
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Your qualifications</h2>
          <p className="text-sm leading-6 text-ink-secondary">
            Select every qualification you hold, then add the required details for each one.
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <FormField id="qualification-search" label="Search qualifications">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                />
                <Input
                  id="qualification-search"
                  type="search"
                  className="pl-9 pr-12"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="e.g. B.Ed or Bachelor"
                />
                {search.length > 0 ? (
                  <button
                    type="button"
                    aria-label="Clear qualification search"
                    className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
                    onClick={() => setSearch('')}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                ) : null}
              </div>
            </FormField>

            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Choose qualifications</h3>
              <p className="text-xs text-ink-secondary">
                {selectedIds.length} selected &middot; {completeCount} complete
              </p>
            </div>

            {qualifications.length === 0 ? (
              <p className="rounded-control border border-dashed border-line p-4 text-sm text-ink-secondary">
                No qualifications are available yet. Refresh the page and try again.
              </p>
            ) : categoryGroups.length === 0 ? (
              <div className="space-y-3 rounded-control border border-dashed border-line p-4">
                <p className="text-sm text-ink-secondary">
                  No qualifications match &ldquo;{search.trim()}&rdquo;.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              </div>
            ) : query.length > 0 ? (
              <div className="space-y-4">
                {categoryGroups.map(({ category, matchingItems }) => (
                  <fieldset key={category} className="space-y-2">
                    <legend className="text-sm font-semibold text-ink">{category}</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {matchingItems.map((item) => {
                        const selected = selectedIds.includes(item.id);

                        return (
                          <label
                            key={item.id}
                            className={`flex min-h-11 items-center gap-3 rounded-control border px-3 text-sm ${
                              selected
                                ? 'border-primary bg-primary-soft text-ink'
                                : 'border-line bg-surface text-ink'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="size-5 shrink-0 accent-primary"
                              checked={selected}
                              onChange={() => toggle(item.id)}
                            />
                            {item.name}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {categoryGroups.map(({ category, items }) => {
                  const open = expandedCategory === category;
                  const selectedInCategory = items.filter((item) =>
                    selectedIds.includes(item.id),
                  ).length;
                  const panelId = `qualification-category-${category.replace(/\s+/g, '-')}`;

                  return (
                    <section
                      key={category}
                      className="overflow-hidden rounded-control border border-line"
                      aria-label={`${category} qualifications`}
                    >
                      <button
                        type="button"
                        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => setExpandedCategory(open ? null : category)}
                      >
                        <span>
                          <span className="block text-sm font-semibold text-ink">{category}</span>
                          <span className="mt-0.5 block text-xs text-ink-secondary">
                            {items.length} {items.length === 1 ? 'qualification' : 'qualifications'}{' '}
                            &middot; {selectedInCategory} selected
                          </span>
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`size-4 shrink-0 text-ink-muted transition-transform ${
                            open ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {open ? (
                        <div
                          id={panelId}
                          className="grid gap-2 border-t border-line p-4 sm:grid-cols-2"
                        >
                          {items.map((item) => {
                            const selected = selectedIds.includes(item.id);

                            return (
                              <label
                                key={item.id}
                                className={`flex min-h-11 items-center gap-3 rounded-control border px-3 text-sm ${
                                  selected
                                    ? 'border-primary bg-primary-soft text-ink'
                                    : 'border-line bg-surface text-ink'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  className="size-5 shrink-0 accent-primary"
                                  checked={selected}
                                  onChange={() => toggle(item.id)}
                                />
                                {item.name}
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {selectedQualifications.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">Qualification details</h3>
                <p className="text-xs text-ink-secondary">
                  {completeCount} of {selectedQualifications.length} complete
                </p>
              </div>

              <div className="space-y-3">
                {selectedQualifications.map((item) => {
                  const value = details[item.id] ?? emptyDetails;
                  const complete = isDetailsComplete(item.id);
                  const open = expandedDetailId === item.id;
                  const panelId = `qualification-details-${item.id}`;
                  const specializationError =
                    attempted && value.specialization.trim().length === 0
                      ? 'Enter a specialization.'
                      : undefined;
                  const instituteError =
                    attempted && value.institute_name.trim().length === 0
                      ? 'Enter an institute name.'
                      : undefined;
                  const yearError =
                    attempted && !isValidYear(value.passing_year)
                      ? `Enter a passing year from 1900 to ${currentYear}.`
                      : undefined;
                  const percentageError =
                    attempted && !isValidPercentage(value.percentage)
                      ? 'Enter a percentage from 0 to 100.'
                      : undefined;

                  return (
                    <section
                      key={item.id}
                      className={`overflow-hidden rounded-control border ${
                        complete ? 'border-line' : 'border-warning/40'
                      }`}
                      aria-label={`Details for ${item.name}`}
                    >
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle"
                          aria-expanded={open}
                          aria-controls={panelId}
                          onClick={() => setExpandedDetailId(open ? null : item.id)}
                        >
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-semibold text-ink">
                              {item.name}
                            </span>
                            <span
                              className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium ${
                                complete ? 'text-success' : 'text-warning'
                              }`}
                            >
                              {complete ? (
                                <CheckCircle2 aria-hidden="true" className="size-3.5" />
                              ) : (
                                <Circle aria-hidden="true" className="size-3.5" />
                              )}
                              {complete ? 'Details complete' : 'Details required'}
                            </span>
                          </span>
                          <ChevronDown
                            aria-hidden="true"
                            className={`size-4 shrink-0 text-ink-muted transition-transform ${
                              open ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          className="min-h-14 shrink-0 border-l border-line px-4 text-sm font-semibold text-primary underline hover:bg-subtle"
                          aria-label={`Remove ${item.name}`}
                          onClick={() => toggle(item.id)}
                        >
                          Remove
                        </button>
                      </div>

                      {open ? (
                        <div id={panelId} className="border-t border-line p-4">
                          <div className="grid gap-4 lg:grid-cols-2">
                            <FormField
                              id={`specialization-${item.id}`}
                              label="Specialization"
                              required
                              error={specializationError}
                            >
                              <Input
                                value={value.specialization}
                                onChange={(event) =>
                                  updateDetail(item.id, 'specialization', event.target.value)
                                }
                              />
                            </FormField>
                            <FormField
                              id={`institute-${item.id}`}
                              label="Institute"
                              required
                              error={instituteError}
                            >
                              <Input
                                value={value.institute_name}
                                onChange={(event) =>
                                  updateDetail(item.id, 'institute_name', event.target.value)
                                }
                              />
                            </FormField>
                            <FormField
                              id={`passing-year-${item.id}`}
                              label="Passing year"
                              required
                              error={yearError}
                            >
                              <Input
                                type="number"
                                min={1900}
                                max={currentYear}
                                inputMode="numeric"
                                value={value.passing_year}
                                onChange={(event) =>
                                  updateDetail(item.id, 'passing_year', event.target.value)
                                }
                              />
                            </FormField>
                            <FormField
                              id={`percentage-${item.id}`}
                              label="Percentage"
                              required
                              error={percentageError}
                            >
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                inputMode="decimal"
                                value={value.percentage}
                                onChange={(event) =>
                                  updateDetail(item.id, 'percentage', event.target.value)
                                }
                              />
                            </FormField>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="rounded-control border border-dashed border-line p-4 text-sm text-ink-secondary">
              Select a qualification above to add its details.
            </p>
          )}

          <OnboardingActions
            previous={previous}
            primaryLabel="Save and continue"
            primaryLoading={mutation.isPending}
            primaryDisabled={selectedIds.length === 0}
            hint={hint}
            onPrimary={() => {
              if (mutation.isPending) {
                return;
              }

              setAttempted(true);
              const payload = buildPayload();

              if (payload !== null) {
                void persist(payload, 'next');
              } else {
                revealFirstIncomplete();
              }
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
