'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { MeResponse, TeacherBaseRequest } from '@rbm/contracts';
import { teacherBaseRequestSchema } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import {
  nextTeacherOnboardingStep,
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const optionalNumber = {
  setValueAs: (value: unknown) => (value === '' ? undefined : Number(value)),
};

const optionalValue = {
  setValueAs: (value: unknown) => (value === '' ? undefined : value),
};

const next = nextTeacherOnboardingStep('personal');
const previous = previousTeacherOnboardingStep('personal');

export function PersonalStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [attempted, setAttempted] = useState(false);
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const teacher = meQuery.data?.teacher;
  const form = useForm<TeacherBaseRequest>({
    resolver: zodResolver(teacherBaseRequestSchema),
    defaultValues: { full_name: '' },
  });
  const { reset } = form;
  const initializedFor = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (teacher === undefined || initializedFor.current === teacher.teacher_id) {
      return;
    }

    initializedFor.current = teacher.teacher_id;
    reset({
      full_name: teacher.full_name,
      gender: teacher.gender ?? undefined,
      date_of_birth: teacher.date_of_birth ?? undefined,
      marital_status: teacher.marital_status ?? undefined,
      english_level: teacher.english_level ?? undefined,
      has_conveyance: teacher.has_conveyance,
      experience_months: teacher.experience_months,
      expected_salary: teacher.expected_salary > 0 ? teacher.expected_salary : undefined,
      salary_type: teacher.salary_type ?? undefined,
      about: teacher.about ?? undefined,
    });
  }, [reset, teacher]);

  const mutation = useMutation({
    mutationFn: api.teacher.updateBase,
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

  async function persist(values: TeacherBaseRequest, destination: 'next' | 'dashboard') {
    try {
      await mutation.mutateAsync(values);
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
    const valid = await form.trigger();

    if (!valid) {
      revealFirstError(rootRef.current);
      return;
    }

    await persist(form.getValues(), 'dashboard');
  });

  if (meQuery.isLoading) {
    return <PageLoader label="Loading your details" />;
  }

  if (meQuery.isError || teacher === undefined) {
    return (
      <Alert variant="error" title="Could not load your details">
        Refresh the page and try again.
      </Alert>
    );
  }

  const errors = form.formState.errors;
  const hasErrors = attempted && Object.keys(errors).length > 0;

  return (
    <div ref={rootRef} className="space-y-6">
      {hasErrors ? (
        <Alert variant="error" title="Check the highlighted fields">
          Some required details are missing or invalid. Fix them before continuing.
        </Alert>
      ) : null}

      {mutation.isError ? (
        <Alert variant="error" title="Could not save your details">
          {mutation.error instanceof Error ? mutation.error.message : 'Try again.'}
        </Alert>
      ) : null}

      <Card>
        <CardContent className="space-y-6 p-5 sm:p-6">
          <p className="text-sm leading-6 text-ink-secondary">
            Tell schools who you are and what kind of teaching role you want. Fields marked{' '}
            <span className="font-semibold text-ink">Required</span> must be completed before you
            continue.
          </p>
          <form
            className="space-y-6"
            noValidate
            onSubmit={form.handleSubmit(
              (values) => {
                if (!mutation.isPending) {
                  void persist(values, 'next');
                }
              },
              () => setAttempted(true),
            )}
          >
            <section className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-secondary">
                Your details
              </h3>

              <FormField id="full_name" label="Full name" required error={errors.full_name?.message}>
                <Input autoComplete="name" required {...form.register('full_name')} />
              </FormField>

              <div className="grid gap-4 lg:grid-cols-2">
                <FormField id="gender" label="Gender" required error={errors.gender?.message}>
                  <Select required {...form.register('gender', optionalValue)}>
                    <option value="">Select gender</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </Select>
                </FormField>
                <FormField
                  id="date_of_birth"
                  label="Date of birth"
                  required
                  error={errors.date_of_birth?.message}
                >
                  <DatePicker
                    value={form.watch('date_of_birth') ?? ''}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(value) => form.setValue('date_of_birth', value, { shouldValidate: true })}
                  />
                </FormField>
                <FormField
                  id="marital_status"
                  label="Marital status"
                  required
                  error={errors.marital_status?.message}
                >
                  <Select required {...form.register('marital_status', optionalValue)}>
                    <option value="">Select marital status</option>
                    <option value="single">Single</option>
                    <option value="married">Married</option>
                    <option value="divorced">Divorced</option>
                    <option value="widowed">Widowed</option>
                  </Select>
                </FormField>
                <FormField
                  id="english_level"
                  label="English level"
                  required
                  error={errors.english_level?.message}
                >
                  <Select required {...form.register('english_level', optionalValue)}>
                    <option value="">Select English level</option>
                    <option value="basic">Basic</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                    <option value="fluent">Fluent</option>
                  </Select>
                </FormField>
              </div>
            </section>

            <section className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-secondary">
                Teaching preferences
              </h3>

              <div className="grid gap-4 lg:grid-cols-2">
                <FormField
                  id="experience_months"
                  label="Experience in months"
                  required
                  hint="For example, 24 months is 2 years."
                  error={errors.experience_months?.message}
                >
                  <Input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    required
                    {...form.register('experience_months', optionalNumber)}
                  />
                </FormField>
                <FormField
                  id="expected_salary"
                  label="Expected salary (INR)"
                  required
                  hint="Use the amount for one hour or one month, based on salary type."
                  error={errors.expected_salary?.message}
                >
                  <Input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    required
                    {...form.register('expected_salary', optionalNumber)}
                  />
                </FormField>
                <FormField
                  id="salary_type"
                  label="Salary type"
                  required
                  error={errors.salary_type?.message}
                >
                  <Select required {...form.register('salary_type', optionalValue)}>
                    <option value="">Select salary type</option>
                    <option value="hourly">Hourly</option>
                    <option value="monthly">Monthly</option>
                    <option value="both">Both</option>
                  </Select>
                </FormField>
                <label className="flex min-h-11 items-center gap-3 self-end text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    className="size-5 rounded border-line-strong accent-primary"
                    {...form.register('has_conveyance')}
                  />
                  I have conveyance
                </label>
              </div>
            </section>

            <FormField id="about" label="About you" optional error={errors.about?.message}>
              <Textarea
                rows={4}
                placeholder="Share your teaching approach, strengths or availability."
                {...form.register('about')}
              />
            </FormField>

            <OnboardingActions
              previous={previous}
              primaryLabel="Save and continue"
              primaryLoading={mutation.isPending}
              onPrimary={() => {
                if (!mutation.isPending) {
                  void form.handleSubmit(
                    (values) => void persist(values, 'next'),
                    () => setAttempted(true),
                  )();
                }
              }}
            />
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
