'use client';

import type { RequirementCreateRequest, RequirementSummary } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';

import { useLocationNames } from '@/lib/locations';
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
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const { stateNameById } = useLocationNames();

  useEffect(() => {
    const pin = (initial?.pincode ?? defaultPincode ?? '').trim();
    if (pin === '' || !/^\d{6}$/.test(pin)) {
      return;
    }

    let active = true;
    void api.master
      .pincode(pin)
      .then((res) => {
        if (!active) return;
        setDistrictId(res.district.id);
        setResolvedDistrict(res.district.name);
        setResolvedState(res.state.name);
        setPincodeHint(`${res.locality_name ? res.locality_name + ', ' : ''}${res.district.name}, ${res.state.name}${res.is_launched ? '' : ' (not launched yet)'}.`);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [defaultPincode, initial?.pincode]);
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

  const subjectsQuery = useQuery({
    queryKey: ['master', 'subjects'],
    queryFn: api.master.subjects,
  });
  const classesQuery = useQuery({ queryKey: ['master', 'classes'], queryFn: api.master.classes });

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

    if (!/^d{6}$/.test(pincode.trim())) {
      next.pincode = 'Enter a valid 6-digit PIN code.';
    } else if (districtId === '') {
      next.pincode = next.pincode ?? 'Resolve the PIN to lock district.';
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
      return null;
    }

    return {
      title: title.trim(),
      subject_id: subjectId,
      class_id: classId,
      pincode: pincode.trim(),
      number_of_teachers: seats,
      salary_min: minimum,
      ...(mode === 'create' ? { status: createStatus } : {}),
      ...(address.trim() === '' ? {} : { address: address.trim() }),
      ...(maximum === undefined ? {} : { salary_max: maximum }),
      ...(experienceRequired.trim() === ''
        ? {}
        : { experience_required: experienceRequired.trim() }),
      ...(hiringType.trim() === '' ? {} : { hiring_type: hiringType.trim() }),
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
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-6" noValidate onSubmit={(event) => void handleSubmit(event)}>
      {disabled ? (
        <Alert variant="warning" title="Editing is unavailable">
          {disabledReason ?? 'This requirement cannot be changed in its current state.'}
        </Alert>
      ) : null}

      {generalError !== null ? (
        <Alert variant="error" title="Could not save the requirement">
          {generalError}
        </Alert>
      ) : null}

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
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Maths teacher for Class 9"
          />
        </FormField>

        <FormField id="requirement-subject" label="Subject *" error={errors.subject_id}>
          <Select
            value={subjectId}
            disabled={disabled}
            onChange={(event) => setSubjectId(event.target.value)}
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
            onChange={(event) => setClassId(event.target.value)}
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
          id="requirement-pincode"
          label="PIN code *"
          error={errors.pincode}
          hint={pincodeHint ?? 'Enter the 6-digit posting PIN. State and district lock from it.'}
        >
          <Input
            inputMode="numeric"
            maxLength={6}
            value={pincode}
            disabled={disabled}
            onChange={(event) => {
              setPincode(event.target.value.replace(/\D/g, '').slice(0, 6));
              setDistrictId('');
              setResolvedDistrict('');
              setResolvedState('');
              setPincodeHint(null);
            }}
            onBlur={async () => {
              const pin = pincode.trim();
              if (!pin) { setPincodeHint(null); return; }
              if (!/^\d{6}$/.test(pin)) { setPincodeHint('Enter a valid 6-digit PIN.'); return; }
              try {
                const res = await api.master.pincode(pin);
                setDistrictId(res.district.id);
                setResolvedDistrict(res.district.name);
                setResolvedState(res.state.name);
                setPincodeHint(`${res.locality_name ? res.locality_name + ', ' : ''}${res.district.name}, ${res.state.name}${res.is_launched ? '' : ' (not launched yet)'}.`);
              } catch (err) {
                setPincodeHint(err instanceof Error ? err.message : 'PIN not found.');
              }
            }}
            placeholder="e.g. 110001"
          />
        </FormField>

        <FormField id="requirement-state" label="State (locked)">
          <Input value={resolvedState || (initial?.district.state_id ? (stateNameById.get(initial.district.state_id) ?? '') : '')} disabled placeholder="Resolved from PIN" />
        </FormField>

        <FormField id="requirement-district" label="District (locked)" error={errors.district_id}>
          <Input value={resolvedDistrict} disabled placeholder="Resolved from PIN" />
        </FormField>

        <FormField id="requirement-address" label="Full address" optional error={errors.address} className="md:col-span-2">
          <Textarea rows={3} value={address} disabled={disabled} onChange={(event) => setAddress(event.target.value)} placeholder="Posting location address (can differ from school profile)" />
        </FormField>

        <FormField
          id="requirement-seats"
          label="Number of teachers *"
          error={errors.number_of_teachers}
        >
          <Input
            inputMode="numeric"
            value={numberOfTeachers}
            disabled={disabled}
            onChange={(event) => setNumberOfTeachers(event.target.value)}
            placeholder="1"
          />
        </FormField>

        <FormField
          id="requirement-experience"
          label="Experience"
          error={errors.experience_required}
          optional
        >
          <Input
            value={experienceRequired}
            disabled={disabled}
            onChange={(event) => setExperienceRequired(event.target.value)}
            placeholder="e.g. 2+ years"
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
            onChange={(event) => setSalaryMin(event.target.value)}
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
            onChange={(event) => setSalaryMax(event.target.value)}
            placeholder="35000"
          />
        </FormField>

        <FormField
          id="requirement-hiring-type"
          label="Hiring type"
          error={errors.hiring_type}
          optional
        >
          <Input
            value={hiringType}
            disabled={disabled}
            onChange={(event) => setHiringType(event.target.value)}
            placeholder="Full time, part time, visiting"
          />
        </FormField>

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
            onChange={(event) => setExtraNotes(event.target.value)}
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
              <option value="open" disabled={!canPublish}>
                Publish now
              </option>
            </Select>
          </FormField>
        ) : null}
      </div>

      {mode === 'create' && !canPublish ? (
        <Alert variant="info" title="Drafts only for now">
          {publishDisabledReason ??
            'Publishing unlocks after the school is approved. Save a draft and publish it later.'}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={submitting} disabled={disabled}>
          {submitLabel}
        </Button>
        <Link
          className="inline-flex h-10 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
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
