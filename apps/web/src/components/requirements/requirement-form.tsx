'use client';

import type { RequirementCreateRequest, RequirementSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useLocationNames } from '@/lib/locations';
import {
  areaNotLaunchedMessage,
  pincodeErrorMessage,
  usePincodeResolution,
} from '@/components/location/use-pincode-resolution';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api, fieldErrors as apiFieldErrors } from '@/lib/api-client';

interface RequirementFormProps {
  mode: 'create' | 'edit';
  initial?: RequirementSummary;
  defaultPincode?: string | null;
  defaultAddress?: string | null;
  disabled?: boolean;
  disabledReason?: string;
  canPublish?: boolean;
  publishDisabledReason?: string;
  submitLabel: string;
  cancelHref: string;
  onSubmit: (input: RequirementCreateRequest) => Promise<void>;
}

export function RequirementForm({
  mode,
  initial,
  defaultPincode,
  defaultAddress,
  disabled = false,
  disabledReason,
  canPublish = true,
  publishDisabledReason,
  submitLabel,
  cancelHref,
  onSubmit,
}: RequirementFormProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [subjectId, setSubjectId] = useState(initial?.subject.id ?? '');
  const [classId, setClassId] = useState(initial?.class.id ?? '');
  const [pincode, setPincode] = useState(initial?.pincode ?? defaultPincode ?? '');
  const [address, setAddress] = useState(initial?.address ?? defaultAddress ?? '');
  const [districtId, setDistrictId] = useState(initial?.district.id ?? '');
  const [resolvedDistrict, setResolvedDistrict] = useState(initial?.district.name ?? '');
  const [resolvedState, setResolvedState] = useState('');
  const [resolvedLaunched, setResolvedLaunched] = useState<boolean | null>(null);
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const { stateNameById } = useLocationNames();
  const [numberOfTeachers, setNumberOfTeachers] = useState(
    initial === undefined ? '' : String(initial.number_of_teachers),
  );
  const [salaryMin, setSalaryMin] = useState(
    initial === undefined ? '' : String(initial.salary_min),
  );
  const [salaryMax, setSalaryMax] = useState(
    initial === undefined || initial.salary_max <= 0 ? '' : String(initial.salary_max),
  );
  const [experienceRequired, setExperienceRequired] = useState(initial?.experience_required ?? '');
  const [hiringType, setHiringType] = useState(initial?.hiring_type ?? '');
  const [extraNotes, setExtraNotes] = useState(initial?.extra_notes ?? '');
  const [createStatus, setCreateStatus] = useState<'draft' | 'open'>('draft');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const pincodeLookup = usePincodeResolution(pincode);

  function clearError(field: string): void {
    setErrors((current) => {
      if (!(field in current)) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function revealFirstError(): void {
    window.setTimeout(() => {
      const root = formRef.current;
      const errorMessage = root?.querySelector<HTMLElement>('[id$="-error"]');

      if (errorMessage !== null && errorMessage !== undefined) {
        errorMessage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        root
          ?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')
          ?.focus({ preventScroll: true });
        return;
      }

      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  }

  useEffect(() => {
    const result = pincodeLookup.result;
    if (result === undefined) {
      return;
    }

    setDistrictId(result.district.id);
    setResolvedDistrict(result.district.name);
    setResolvedState(result.state.name);
    setResolvedLaunched(result.is_launched);
    setPincodeError(null);
    setPincodeHint(
      result.is_launched
        ? `${result.locality_name ? result.locality_name + ', ' : ''}${result.district.name}, ${result.state.name}.`
        : areaNotLaunchedMessage(result.district.name),
    );

    if (!result.is_launched) {
      setCreateStatus((current) => (current === 'open' ? 'draft' : current));
    }
  }, [pincodeLookup.result]);

  useEffect(() => {
    const error = pincodeLookup.error;
    if (error === null || error === undefined) {
      return;
    }

    setPincodeError(pincodeErrorMessage(error, pincode.trim()));
    setPincodeHint(null);
    setResolvedLaunched(null);
    setDistrictId('');
    setResolvedDistrict('');
    setResolvedState('');
  }, [pincodeLookup.error, pincode]);

  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
  });
  const classesQuery = useQuery({ queryKey: ['master', 'classes'], queryFn: api.master.classes });
  const experienceLevelsQuery = useQuery({
    queryKey: ['master', 'experience-levels'],
    queryFn: api.master.experienceLevels,
  });
  const hiringTypesQuery = useQuery({
    queryKey: ['master', 'hiring-types'],
    queryFn: api.master.hiringTypes,
  });
  const experienceLevels = experienceLevelsQuery.data?.items ?? [];
  const hiringTypes = hiringTypesQuery.data?.items ?? [];

  function validate(): RequirementCreateRequest | null {
    const next: Record<string, string> = {};
    const seats = Number(numberOfTeachers);
    const minimum = Number(salaryMin);
    const maximum = salaryMax.trim() === '' ? undefined : Number(salaryMax);

    if (title.trim().length === 0) {
      next.title = 'Enter a title.';
    }

    if (subjectId === '') {
      next.subject_id = 'Choose a subject.';
    }

    if (classId === '') {
      next.class_id = 'Choose a class.';
    }

    if (experienceRequired === '') {
      next.experience_required = 'Choose an experience level.';
    }

    if (hiringType === '') {
      next.hiring_type = 'Choose a hiring type.';
    }

    if (!/^\d{6}$/.test(pincode.trim())) {
      next.pincode = 'Enter a valid 6-digit PIN code.';
    } else if (pincodeError !== null) {
      next.pincode = pincodeError;
    } else if (districtId === '') {
      next.pincode = next.pincode ?? 'Resolve the PIN to lock district.';
    } else if (
      resolvedLaunched === false &&
      ((mode === 'create' && createStatus === 'open') ||
        (mode === 'edit' && initial?.status === 'open' && districtId !== initial.district.id))
    ) {
      next.pincode = `${areaNotLaunchedMessage(resolvedDistrict)} Save this requirement as a draft or choose a PIN in a launched district.`;
    }

    if (!Number.isInteger(seats) || seats <= 0) {
      next.number_of_teachers = 'Enter a whole number greater than zero.';
    }

    if (salaryMin.trim() === '' || !Number.isFinite(minimum) || minimum <= 0) {
      next.salary_min = 'Enter a salary greater than zero.';
    }

    if (maximum !== undefined && (!Number.isFinite(maximum) || maximum < minimum)) {
      next.salary_max = 'Must be greater than or equal to the minimum.';
    }

    setErrors(next);

    if (Object.keys(next).length > 0) {
      revealFirstError();
      return null;
    }

    return {
      title: title.trim(),
      subject_id: subjectId,
      class_id: classId,
      pincode: pincode.trim(),
      number_of_teachers: seats,
      salary_min: minimum,
      experience_required: experienceRequired,
      hiring_type: hiringType,
      ...(mode === 'create' ? { status: createStatus } : {}),
      ...(address.trim() === '' ? {} : { address: address.trim() }),
      ...(maximum === undefined ? {} : { salary_max: maximum }),
      ...(extraNotes.trim() === '' ? {} : { extra_notes: extraNotes.trim() }),
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (disabled || submitting) {
      return;
    }

    const input = validate();

    if (input === null) {
      return;
    }

    setSubmitting(true);
    setGeneralError(null);

    try {
      await onSubmit(input);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors((current) => ({ ...current, ...apiFieldErrors(error) }));
        setGeneralError(error.message);
      } else {
        setGeneralError('The requirement could not be saved. Try again.');
      }

      revealFirstError();
    } finally {
      setSubmitting(false);
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <form
      ref={formRef}
      className="space-y-6"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {disabled ? (
        <Alert variant="warning" title="Editing is unavailable">
          {disabledReason ?? 'This requirement cannot be changed in its current state.'}
        </Alert>
      ) : null}

      {generalError !== null ? (
        <div ref={errorRef}>
          <Alert variant="error" title="Could not save the requirement">
            {generalError}
          </Alert>
        </div>
      ) : null}

      {errorCount > 0 ? (
        <Alert variant="error" title="Check the highlighted fields">
          {errorCount === 1
            ? 'One field needs attention before the requirement can be saved.'
            : `${errorCount} fields need attention before the requirement can be saved.`}
        </Alert>
      ) : null}

      <fieldset className="rounded-card border border-line bg-canvas/35 p-4 sm:p-5">
        <legend className="px-1.5 text-sm font-semibold text-primary">Role details</legend>
        <p className="mb-4 text-sm text-ink-secondary">
          One requirement covers one subject, one class and one hiring type.
        </p>
        <div className="grid gap-5 md:grid-cols-2">
          <FormField
            id="requirement-title"
            label="Title *"
            error={errors.title}
            className="md:col-span-2"
          >
            <Input
              value={title}
              disabled={disabled}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError('title');
              }}
              placeholder="Maths teacher for Class 9"
            />
          </FormField>

          <FormField id="requirement-subject" label="Subject *" error={errors.subject_id}>
            <Select
              value={subjectId}
              disabled={disabled}
              onChange={(event) => {
                setSubjectId(event.target.value);
                clearError('subject_id');
              }}
            >
              <option value="">Choose a subject</option>
              {(subjectsQuery.data?.items ?? []).map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="requirement-class" label="Class *" error={errors.class_id}>
            <Select
              value={classId}
              disabled={disabled}
              onChange={(event) => {
                setClassId(event.target.value);
                clearError('class_id');
              }}
            >
              <option value="">Choose a class</option>
              {(classesQuery.data?.items ?? []).map((teachingClass) => (
                <option key={teachingClass.id} value={teachingClass.id}>
                  {teachingClass.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="requirement-experience"
            label="Experience *"
            error={
              errors.experience_required ??
              (experienceLevelsQuery.isError ? 'Could not load experience levels.' : undefined)
            }
          >
            <Select
              value={experienceRequired}
              disabled={disabled || experienceLevelsQuery.isPending}
              onChange={(event) => {
                setExperienceRequired(event.target.value);
                clearError('experience_required');
              }}
            >
              <option value="">Choose an experience level</option>
              {experienceRequired !== '' &&
              !experienceLevels.some((option) => option.name === experienceRequired) ? (
                <option value={experienceRequired}>{experienceRequired} (unavailable)</option>
              ) : null}
              {experienceLevels.map((option) => (
                <option key={option.id} value={option.name}>
                  {option.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            id="requirement-hiring-type"
            label="Hiring type *"
            error={
              errors.hiring_type ??
              (hiringTypesQuery.isError ? 'Could not load hiring types.' : undefined)
            }
          >
            <Select
              value={hiringType}
              disabled={disabled || hiringTypesQuery.isPending}
              onChange={(event) => {
                setHiringType(event.target.value);
                clearError('hiring_type');
              }}
            >
              <option value="">Choose a hiring type</option>
              {hiringType !== '' && !hiringTypes.some((option) => option.name === hiringType) ? (
                <option value={hiringType}>{hiringType} (unavailable)</option>
              ) : null}
              {hiringTypes.map((option) => (
                <option key={option.id} value={option.name}>
                  {option.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
      </fieldset>

      <fieldset className="rounded-card border border-line bg-canvas/35 p-4 sm:p-5">
        <legend className="px-1.5 text-sm font-semibold text-primary">Location</legend>
        <p className="mb-4 text-sm text-ink-secondary">
          The 6-digit PIN resolves the state and district for matching.
        </p>
        <div className="grid gap-5 md:grid-cols-2">
          <FormField
            id="requirement-pincode"
            label="PIN code *"
            error={errors.pincode ?? pincodeError ?? undefined}
            hint={pincodeHint ?? 'Enter the 6-digit posting PIN. State and district lock from it.'}
          >
            <Input
              inputMode="numeric"
              maxLength={6}
              value={pincode}
              disabled={disabled}
              onChange={(event) => {
                const value = event.target.value.replace(/\D/g, '').slice(0, 6);
                setPincode(value);
                setPincodeError(null);
                setResolvedLaunched(null);
                setDistrictId('');
                setResolvedDistrict('');
                setResolvedState('');
                setPincodeHint(null);
                clearError('pincode');
              }}
              onBlur={() => {
                const pin = pincode.trim();
                if (pin === '') {
                  setPincodeError(null);
                  setPincodeHint(null);
                  return;
                }
                if (!/^\d{6}$/.test(pin)) {
                  setPincodeError('Enter a valid 6-digit PIN.');
                  setPincodeHint(null);
                  return;
                }
                void pincodeLookup.refetch();
              }}
              placeholder="e.g. 110001"
            />
          </FormField>

          <FormField id="requirement-state" label="State (locked)">
            <Input
              value={
                resolvedState ||
                (initial?.district.state_id
                  ? (stateNameById.get(initial.district.state_id) ?? '')
                  : '')
              }
              disabled
              placeholder="Resolved from PIN"
            />
          </FormField>

          <FormField id="requirement-district" label="District (locked)" error={errors.district_id}>
            <Input value={resolvedDistrict} disabled placeholder="Resolved from PIN" />
          </FormField>

          <FormField
            id="requirement-address"
            label="Full address"
            optional
            error={errors.address}
            className="md:col-span-2"
          >
            <Textarea
              rows={3}
              value={address}
              disabled={disabled}
              onChange={(event) => {
                setAddress(event.target.value);
                clearError('address');
              }}
              placeholder="Posting location address (can differ from school profile)"
            />
          </FormField>
        </div>
      </fieldset>

      <fieldset className="rounded-card border border-line bg-canvas/35 p-4 sm:p-5">
        <legend className="px-1.5 text-sm font-semibold text-primary">Seats and salary</legend>
        <p className="mb-4 text-sm text-ink-secondary">
          Tell teachers how many positions are open and the monthly salary range.
        </p>
        <div className="grid gap-5 md:grid-cols-3">
          <FormField
            id="requirement-seats"
            label="Number of teachers *"
            error={errors.number_of_teachers}
          >
            <Input
              inputMode="numeric"
              value={numberOfTeachers}
              disabled={disabled}
              onChange={(event) => {
                setNumberOfTeachers(event.target.value);
                clearError('number_of_teachers');
              }}
              placeholder="1"
            />
          </FormField>

          <FormField
            id="requirement-salary-min"
            label="Salary minimum (INR) *"
            error={errors.salary_min}
          >
            <Input
              inputMode="numeric"
              value={salaryMin}
              disabled={disabled}
              onChange={(event) => {
                setSalaryMin(event.target.value);
                clearError('salary_min');
              }}
              placeholder="25000"
            />
          </FormField>

          <FormField
            id="requirement-salary-max"
            label="Salary maximum (INR)"
            error={errors.salary_max}
            optional
          >
            <Input
              inputMode="numeric"
              value={salaryMax}
              disabled={disabled}
              onChange={(event) => {
                setSalaryMax(event.target.value);
                clearError('salary_max');
              }}
              placeholder="35000"
            />
          </FormField>
        </div>
      </fieldset>

      <fieldset className="rounded-card border border-line bg-canvas/35 p-4 sm:p-5">
        <legend className="px-1.5 text-sm font-semibold text-primary">Notes and visibility</legend>
        <p className="mb-4 text-sm text-ink-secondary">
          Add useful context for teachers{mode === 'create' ? ' and choose when to save' : ''}.
        </p>
        <div className="grid gap-5 md:grid-cols-2">
          <FormField
            id="requirement-notes"
            label="Extra notes"
            error={errors.extra_notes}
            optional
            className="md:col-span-2"
          >
            <Textarea
              rows={4}
              value={extraNotes}
              disabled={disabled}
              onChange={(event) => {
                setExtraNotes(event.target.value);
                clearError('extra_notes');
              }}
              placeholder="Anything a teacher should know about this role."
            />
          </FormField>

          {mode === 'create' ? (
            <FormField
              id="requirement-visibility"
              label="Visibility *"
              hint="Drafts are private to you. Publishing makes the requirement visible to the admin team and unlocks sourcing."
              className="md:col-span-2"
            >
              <Select
                value={createStatus}
                disabled={disabled}
                onChange={(event) => setCreateStatus(event.target.value as 'draft' | 'open')}
              >
                <option value="draft">Save as draft</option>
                <option value="open" disabled={!canPublish || resolvedLaunched === false}>
                  Publish now
                </option>
              </Select>
            </FormField>
          ) : null}
        </div>
      </fieldset>

      {mode === 'create' && !canPublish ? (
        <Alert variant="info" title="Drafts only for now">
          {publishDisabledReason ??
            'Publishing unlocks after the school is approved. Save a draft and publish it later.'}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Button type="submit" loading={submitting} disabled={disabled}>
          {submitLabel}
        </Button>
        <Link
          className="inline-flex min-h-11 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:bg-subtle"
          href={cancelHref}
        >
          Cancel
        </Link>
        {mode === 'create' ? (
          <p className="text-sm text-ink-muted">
            One requirement covers one subject and one class.
          </p>
        ) : null}
      </div>
    </form>
  );
}
