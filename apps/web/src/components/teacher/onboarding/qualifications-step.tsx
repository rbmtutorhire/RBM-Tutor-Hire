'use client';

import type { MeResponse, TeacherDomainRequest } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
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
    const year = Number(value.passing_year);
    const percentage = Number(value.percentage);

    return (
      value.specialization.trim().length > 0 &&
      value.institute_name.trim().length > 0 &&
      Number.isInteger(year) &&
      year >= 1900 &&
      year <= currentYear &&
      value.percentage.trim().length > 0 &&
      percentage >= 0 &&
      percentage <= 100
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
      revealFirstError(rootRef.current);
      return;
    }

    setValidationError(null);
    await persist(payload, 'dashboard');
  });

  function toggle(id: string): void {
    setValidationError(null);

    if (selectedIds.includes(id)) {
      setSelectedIds((current) => current.filter((value) => value !== id));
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

  const hint =
    selectedIds.length === 0
      ? 'Select at least one qualification.'
      : 'Add specialization, institute, passing year and percentage for every selected qualification.';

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

      {attempted && selectedIds.length > 0 && !selectedIds.every(isDetailsComplete) ? (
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
          <div className="space-y-5">
            {[...categories.entries()].map(([category, items]) => (
              <fieldset key={category} className="space-y-3">
                <legend className="text-sm font-semibold text-ink">{category}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {items.map((item) => (
                    <label
                      key={item.id}
                      className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggle(item.id)}
                      />
                      {item.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>

          {selectedQualifications.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-ink">Qualification details</h3>
              {selectedQualifications.map((item) => {
                const value = details[item.id] ?? emptyDetails;
                const complete = isDetailsComplete(item.id);
                const fieldError = (field: keyof QualificationDetails, message: string) =>
                  attempted && !isDetailsComplete(item.id) && value[field].trim().length === 0
                    ? message
                    : undefined;

                return (
                  <section
                    key={item.id}
                    className="rounded-control border border-line p-4"
                    aria-label={`Details for ${item.name}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-ink">{item.name}</h4>
                        <p className="text-xs text-ink-secondary">
                          {complete ? 'Details complete' : 'Details needed'}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          complete
                            ? 'bg-success-soft text-success'
                            : 'bg-accent-soft text-accent-text'
                        }`}
                      >
                        {complete ? (
                          <CheckCircle2 aria-hidden="true" className="size-3.5" />
                        ) : (
                          <Circle aria-hidden="true" className="size-3.5" />
                        )}
                        {complete ? 'Complete' : 'Required'}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <FormField
                        id={`specialization-${item.id}`}
                        label="Specialization"
                        error={fieldError('specialization', 'Enter a specialization.')}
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
                        error={fieldError('institute_name', 'Enter an institute name.')}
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
                        error={
                          attempted && !isDetailsComplete(item.id)
                            ? 'Enter a valid passing year.'
                            : undefined
                        }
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
                        error={
                          attempted && !isDetailsComplete(item.id)
                            ? 'Enter a percentage from 0 to 100.'
                            : undefined
                        }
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
                  </section>
                );
              })}
            </div>
          ) : null}

          <OnboardingActions
            previous={previous}
            primaryLabel="Save and continue"
            primaryLoading={mutation.isPending}
            primaryDisabled={selectedIds.length === 0}
            hint={hint}
            onPrimary={() => {
              setAttempted(true);
              const payload = buildPayload();

              if (payload !== null) {
                void persist(payload, 'next');
              } else {
                revealFirstError(rootRef.current);
              }
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
