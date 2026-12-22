'use client';

import type { MeResponse, TeacherDomainRequest } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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

  const selectedClasses = classes.filter((item) => selections[item.id] !== undefined);
  const pairs = Object.entries(selections).flatMap(([classId, subjectIds]) =>
    subjectIds.map((subjectId) => ({ class_id: classId, subject_id: subjectId })),
  );
  const hasEmptyClass = Object.values(selections).some((subjectIds) => subjectIds.length === 0);
  const canSave = pairs.length > 0 && !hasEmptyClass;
  const hint =
    pairs.length === 0
      ? 'Select at least one class and one subject.'
      : hasEmptyClass
        ? 'Every selected class needs at least one subject.'
        : undefined;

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
            Select your classes first. Then open each class and choose every subject you can teach
            in it.
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-ink">Classes</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((item) => {
                const selected = selections[item.id] !== undefined;

                return (
                  <label
                    key={item.id}
                    className={`flex min-h-11 items-center gap-3 rounded-control border px-3 text-sm ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent-text'
                        : 'border-line bg-surface text-ink'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={selected}
                      onChange={() => toggleClass(item.id)}
                    />
                    {item.name}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Subjects by class</h3>
              <p className="text-xs text-ink-secondary">
                {selectedClasses.length} {selectedClasses.length === 1 ? 'class' : 'classes'} ·{' '}
                {pairs.length} {pairs.length === 1 ? 'subject pair' : 'subject pairs'}
              </p>
            </div>

            {selectedClasses.length === 0 ? (
              <p className="rounded-control border border-dashed border-line p-4 text-sm text-ink-secondary">
                Select at least one class to choose its subjects.
              </p>
            ) : (
              <div className="space-y-3">
                {selectedClasses.map((item) => {
                  const selectedSubjectIds = selections[item.id] ?? [];
                  const allowed = allowedByClass.get(item.id) ?? new Set<string>();
                  const visibleSubjects = subjects.filter((subject) => allowed.has(subject.id));
                  const open = expandedClassId === item.id;
                  const allSelected =
                    visibleSubjects.length > 0 &&
                    visibleSubjects.every((subject) => selectedSubjectIds.includes(subject.id));

                  return (
                    <section
                      key={item.id}
                      className="overflow-hidden rounded-control border border-line"
                      aria-label={`Subjects for ${item.name}`}
                    >
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          className="flex min-h-14 flex-1 items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle"
                          aria-expanded={open}
                          onClick={() => setExpandedClassId(open ? null : item.id)}
                        >
                          <span>
                            <span className="block text-sm font-semibold text-ink">
                              {item.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-ink-secondary">
                              {selectedSubjectIds.length} selected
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
                          className="min-h-14 border-l border-line px-4 text-sm font-semibold text-primary underline"
                          onClick={() => toggleClass(item.id)}
                        >
                          Remove
                        </button>
                      </div>

                      {open ? (
                        <div className="space-y-3 border-t border-line p-4">
                          {visibleSubjects.length === 0 ? (
                            <p className="text-sm text-ink-secondary">
                              No subjects are available for this class. Remove it and choose
                              another.
                            </p>
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-xs text-ink-secondary">
                                  Valid subjects for {item.name}
                                </p>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setValidationError(null);
                                    setSelections((current) => ({
                                      ...current,
                                      [item.id]: allSelected
                                        ? []
                                        : visibleSubjects.map((subject) => subject.id),
                                    }));
                                  }}
                                >
                                  {allSelected ? 'Clear all' : 'Select all'}
                                </Button>
                              </div>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {visibleSubjects.map((subject) => (
                                  <label
                                    key={subject.id}
                                    className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-sm"
                                  >
                                    <input
                                      type="checkbox"
                                      className="size-5"
                                      checked={selectedSubjectIds.includes(subject.id)}
                                      onChange={() => toggleSubject(item.id, subject.id)}
                                    />
                                    {subject.name}
                                  </label>
                                ))}
                              </div>
                            </>
                          )}

                          {visibleSubjects.length > 0 && selectedSubjectIds.length === 0 ? (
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
