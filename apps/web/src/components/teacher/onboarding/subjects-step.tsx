'use client';

import type { MeResponse, TeacherDomainRequest } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Search, X } from 'lucide-react';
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

const next = nextTeacherOnboardingStep('subjects');
const previous = previousTeacherOnboardingStep('subjects');

export function SubjectsStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
  });
  const classesQuery = useQuery({ queryKey: ['master', 'classes'], queryFn: api.master.classes });
  const classSubjectsQuery = useQuery({
    queryKey: ['master', 'class-subjects'],
    queryFn: api.master.classSubjects,
  });
  const teacher = meQuery.data?.teacher;
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [expandedClassId, setExpandedClassId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const initializedFor = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (teacher === undefined || initializedFor.current === teacher.teacher_id) {
      return;
    }

    initializedFor.current = teacher.teacher_id;
    const initial: Record<string, string[]> = {};

    for (const pair of teacher.class_subjects) {
      (initial[pair.class_id] ??= []).push(pair.subject_id);
    }

    setSelections(initial);
    setExpandedClassId(Object.keys(initial)[0] ?? null);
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

  function buildPayload(): TeacherDomainRequest | null {
    if (teacher === undefined) {
      return null;
    }

    const classSubjects = Object.entries(selections).flatMap(([classId, subjectIds]) =>
      subjectIds.map((subjectId) => ({ class_id: classId, subject_id: subjectId })),
    );
    const hasEmptyClass = Object.values(selections).some((subjectIds) => subjectIds.length === 0);

    if (classSubjects.length === 0 || hasEmptyClass) {
      return null;
    }

    return {
      class_subjects: classSubjects,
      qualifications: teacher.qualifications.map((qualification) => ({
        qualification_id: qualification.id,
        specialization: qualification.specialization,
        institute_name: qualification.institute_name,
        passing_year: qualification.passing_year,
        percentage: qualification.percentage,
      })),
    };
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
    const payload = buildPayload();

    if (payload === null) {
      setValidationError(
        'Select at least one subject for every selected class before saving and exiting.',
      );
      revealFirstError(rootRef.current);
      return;
    }

    setValidationError(null);
    await persist(payload, 'dashboard');
  });

  function toggleClass(classId: string): void {
    setValidationError(null);

    if (selections[classId] === undefined) {
      setSelections((current) => ({ ...current, [classId]: [] }));
      setExpandedClassId(classId);
      return;
    }

    setSelections((current) => {
      const nextSelections = { ...current };
      delete nextSelections[classId];
      return nextSelections;
    });

    if (expandedClassId === classId) {
      setExpandedClassId(null);
    }
  }

  function toggleSubject(classId: string, subjectId: string): void {
    setValidationError(null);
    setSelections((current) => {
      const selected = current[classId] ?? [];

      return {
        ...current,
        [classId]: selected.includes(subjectId)
          ? selected.filter((id) => id !== subjectId)
          : [...selected, subjectId],
      };
    });
  }

  function setShownSubjects(classId: string, subjectIds: string[], clear: boolean): void {
    setValidationError(null);
    setSelections((current) => {
      const selected = current[classId] ?? [];

      return {
        ...current,
        [classId]: clear
          ? selected.filter((id) => !subjectIds.includes(id))
          : [...selected, ...subjectIds.filter((id) => !selected.includes(id))],
      };
    });
  }

  if (
    meQuery.isLoading ||
    subjectsQuery.isLoading ||
    classesQuery.isLoading ||
    classSubjectsQuery.isLoading
  ) {
    return <PageLoader label="Loading subjects and classes" />;
  }

  if (
    meQuery.isError ||
    subjectsQuery.isError ||
    classesQuery.isError ||
    classSubjectsQuery.isError ||
    teacher === undefined ||
    subjectsQuery.data === undefined ||
    classesQuery.data === undefined ||
    classSubjectsQuery.data === undefined
  ) {
    return (
      <Alert variant="error" title="Could not load subjects and classes">
        Refresh the page and try again.
      </Alert>
    );
  }

  const subjects = subjectsQuery.data.items;
  const classes = classesQuery.data.items;
  const classSubjects = classSubjectsQuery.data.items;
  const allowedByClass = new Map<string, Set<string>>();

  for (const mapping of classSubjects) {
    const allowed = allowedByClass.get(mapping.class_id) ?? new Set<string>();
    allowed.add(mapping.subject_id);
    allowedByClass.set(mapping.class_id, allowed);
  }

  const pairs = Object.entries(selections).flatMap(([classId, subjectIds]) =>
    subjectIds.map((subjectId) => ({ class_id: classId, subject_id: subjectId })),
  );
  const selectedClassCount = Object.keys(selections).length;
  const hasEmptyClass = Object.values(selections).some((subjectIds) => subjectIds.length === 0);
  const canSave = pairs.length > 0 && !hasEmptyClass;
  const hint =
    pairs.length === 0
      ? 'Select at least one class and one subject.'
      : hasEmptyClass
        ? 'Every selected class needs at least one subject.'
        : undefined;
  const query = search.trim().toLowerCase();
  const classViews = classes
    .map((item) => {
      const allowed = allowedByClass.get(item.id) ?? new Set<string>();
      const visibleSubjects = subjects.filter((subject) => allowed.has(subject.id));
      const classNameMatches = query.length === 0 || item.name.toLowerCase().includes(query);
      const shownSubjects =
        query.length === 0 || classNameMatches
          ? visibleSubjects
          : visibleSubjects.filter((subject) => subject.name.toLowerCase().includes(query));

      return {
        item,
        visibleSubjects,
        shownSubjects,
        matches: query.length === 0 || classNameMatches || shownSubjects.length > 0,
      };
    })
    .filter((view) => view.matches);

  return (
    <div ref={rootRef} className="space-y-6">
      {validationError !== null ? (
        <Alert variant="error" title="Could not save and exit">
          {validationError}
        </Alert>
      ) : null}

      {mutation.isError ? (
        <Alert variant="error" title="Could not save subjects and classes">
          {mutation.error instanceof Error ? mutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">What can you teach?</h2>
          <p className="text-sm leading-6 text-ink-secondary">
            Choose every class you can teach, then open it to select its valid subjects. Every
            selected class needs at least one subject.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <FormField id="class-search" label="Search classes or subjects">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              />
              <Input
                id="class-search"
                type="search"
                className="pl-9 pr-12"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="e.g. Class 10 or Mathematics"
              />
              {search.length > 0 ? (
                <button
                  type="button"
                  aria-label="Clear class search"
                  className="absolute right-1 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
                  onClick={() => setSearch('')}
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>
          </FormField>

          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Classes and subjects</h3>
              <p className="text-xs text-ink-secondary">
                {selectedClassCount} {selectedClassCount === 1 ? 'class' : 'classes'} &middot;{' '}
                {pairs.length} {pairs.length === 1 ? 'subject pair' : 'subject pairs'}
              </p>
            </div>

            {classViews.length === 0 ? (
              <div className="space-y-3 rounded-control border border-dashed border-line p-4">
                <p className="text-sm text-ink-secondary">
                  No classes or subjects match &ldquo;{search.trim()}&rdquo;.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {classViews.map(({ item, visibleSubjects, shownSubjects }) => {
                  const selected = selections[item.id] !== undefined;
                  const selectedSubjectIds = selections[item.id] ?? [];
                  const open = expandedClassId === item.id;
                  const panelId = `subjects-${item.id}`;
                  const allShownSelected =
                    shownSubjects.length > 0 &&
                    shownSubjects.every((subject) => selectedSubjectIds.includes(subject.id));
                  const shownIds = shownSubjects.map((subject) => subject.id);
                  const selectedLabel =
                    selectedSubjectIds.length === 0
                      ? 'Select at least one subject'
                      : `${selectedSubjectIds.length} ${
                          selectedSubjectIds.length === 1 ? 'subject' : 'subjects'
                        } selected`;

                  return (
                    <section
                      key={item.id}
                      className={`overflow-hidden rounded-control border bg-surface ${
                        selected ? 'border-primary' : 'border-line'
                      }`}
                      aria-label={`Subjects for ${item.name}`}
                    >
                      <div className="flex items-stretch">
                        <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-3">
                          <input
                            type="checkbox"
                            className="size-5 shrink-0 accent-primary"
                            checked={selected}
                            aria-label={`Select ${item.name}`}
                            onChange={() => toggleClass(item.id)}
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-ink">
                              {item.name}
                            </span>
                            <span
                              className={`mt-0.5 block text-xs ${
                                selected && selectedSubjectIds.length === 0
                                  ? 'font-medium text-danger'
                                  : 'text-ink-secondary'
                              }`}
                            >
                              {selected
                                ? selectedLabel
                                : `${visibleSubjects.length} ${
                                    visibleSubjects.length === 1 ? 'subject' : 'subjects'
                                  } available`}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          className="inline-flex min-h-14 min-w-14 shrink-0 items-center justify-center border-l border-line px-4 text-ink-secondary hover:bg-subtle hover:text-primary"
                          aria-label={`${open ? 'Hide' : 'Show'} subjects for ${item.name}`}
                          aria-expanded={open}
                          aria-controls={panelId}
                          onClick={() => setExpandedClassId(open ? null : item.id)}
                        >
                          <ChevronDown
                            aria-hidden="true"
                            className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`}
                          />
                        </button>
                      </div>

                      {open ? (
                        <div id={panelId} className="space-y-3 border-t border-line p-4">
                          {visibleSubjects.length === 0 ? (
                            <p className="text-sm text-ink-secondary">
                              No subjects are available for this class. Remove it and choose
                              another.
                            </p>
                          ) : shownSubjects.length === 0 ? (
                            <div className="space-y-3">
                              <p className="text-sm text-ink-secondary">
                                No subjects in {item.name} match &ldquo;{search.trim()}&rdquo;.
                              </p>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setSearch('')}
                              >
                                Clear search
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs text-ink-secondary">
                                  {selected
                                    ? `Valid subjects for ${item.name}`
                                    : 'Selecting a subject also selects this class.'}
                                </p>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    setShownSubjects(item.id, shownIds, allShownSelected)
                                  }
                                >
                                  {allShownSelected
                                    ? query.length > 0
                                      ? 'Clear shown'
                                      : 'Clear all'
                                    : query.length > 0
                                      ? 'Select shown'
                                      : 'Select all'}
                                </Button>
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {shownSubjects.map((subject) => {
                                  const checked = selectedSubjectIds.includes(subject.id);

                                  return (
                                    <label
                                      key={subject.id}
                                      className={`flex min-h-11 items-center gap-3 rounded-control border px-3 text-sm ${
                                        checked
                                          ? 'border-primary bg-primary-soft text-ink'
                                          : 'border-line bg-surface text-ink'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        className="size-5 shrink-0 accent-primary"
                                        checked={checked}
                                        onChange={() => toggleSubject(item.id, subject.id)}
                                      />
                                      {subject.name}
                                    </label>
                                  );
                                })}
                              </div>
                            </>
                          )}

                          {selected && selectedSubjectIds.length === 0 ? (
                            <p className="text-sm font-medium text-danger">
                              Select at least one subject for {item.name}.
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          <OnboardingActions
            previous={previous}
            primaryLabel="Save and continue"
            primaryLoading={mutation.isPending}
            primaryDisabled={!canSave}
            hint={hint}
            onPrimary={() => {
              if (mutation.isPending) {
                return;
              }

              const payload = buildPayload();

              if (payload !== null) {
                void persist(payload, 'next');
              }
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
