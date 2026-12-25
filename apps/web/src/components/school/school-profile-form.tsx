'use client';

import type { SchoolProfileUpdateRequest, SchoolSummary } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useLocationNames } from '@/lib/locations';
import {
  areaNotLaunchedMessage,
  pincodeErrorMessage,
  usePincodeResolution,
} from '@/components/location/use-pincode-resolution';
import { useOnboardingDirty, useOnboardingSaveExit } from '@/components/onboarding/save-exit';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ApiError, api, fieldErrors as apiFieldErrors } from '@/lib/api-client';

export type SchoolProfileSection = 'full' | 'identity' | 'location' | 'contact';

const sectionCopy: Record<SchoolProfileSection, { title: string; description: string }> = {
  full: {
    title: 'School details',
    description:
      'Name and contact person come from registration. Add the rest to finish your profile.',
  },
  identity: {
    title: 'School identity',
    description: 'Confirm the legal school name, type and board. Website and year are optional.',
  },
  location: {
    title: 'School location',
    description: 'Add the school address, then choose the state, district and area (PIN).',
  },
  contact: {
    title: 'Authorized contact',
    description: 'Save the contact person, phone and email before verifying both channels.',
  },
};

export function SchoolProfileForm({
  school,
  section = 'full',
  submitLabel = 'Save details',
  hideHeading = false,
  onSaved,
  onSaveExit,
  onDirtyChange,
  onBack,
}: {
  school: SchoolSummary;
  section?: SchoolProfileSection;
  submitLabel?: string;
  hideHeading?: boolean;
  onSaved?: () => void;
  onSaveExit?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onBack?: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(school.name);
  const [contactPerson, setContactPerson] = useState(school.contact_person ?? '');
  const [phone, setPhone] = useState(school.phone ?? '');
  const [email, setEmail] = useState(school.email ?? '');
  const [address, setAddress] = useState(school.address ?? '');
  const [pincode, setPincode] = useState(school.pincode ?? '');
  const [districtId, setDistrictId] = useState(school.district_id ?? '');
  const [resolvedDistrictName, setResolvedDistrictName] = useState('');
  const [resolvedStateName, setResolvedStateName] = useState('');
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [schoolTypeId, setSchoolTypeId] = useState(school.school_type_id ?? '');
  const [boardId, setBoardId] = useState(school.board_id ?? '');
  const [website, setWebsite] = useState(school.website ?? '');
  const [establishedYear, setEstablishedYear] = useState(
    school.established_year > 0 ? String(school.established_year) : '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);
  const pincodeLookup = usePincodeResolution(pincode);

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
    setResolvedDistrictName(result.district.name);
    setResolvedStateName(result.state.name);
    setPincodeError(null);
    setPincodeHint(
      result.is_launched
        ? `${result.locality_name ? result.locality_name + ', ' : ''}${result.district.name}, ${result.state.name}.`
        : areaNotLaunchedMessage(result.district.name),
    );
  }, [pincodeLookup.result]);

  useEffect(() => {
    const error = pincodeLookup.error;
    if (error === null || error === undefined) {
      return;
    }

    setPincodeError(pincodeErrorMessage(error, pincode.trim()));
    setDistrictId('');
    setResolvedDistrictName('');
    setResolvedStateName('');
    setPincodeHint(null);
  }, [pincodeLookup.error, pincode]);

  function snapshot(): string {
    return JSON.stringify({
      name,
      contactPerson,
      phone,
      email,
      address,
      pincode,
      districtId,
      schoolTypeId,
      boardId,
      website,
      establishedYear,
    });
  }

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

  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshot());
  const dirty = snapshot() !== savedSnapshot;

  useOnboardingDirty(dirty);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [dirty]);

  const boardsQuery = useQuery({ queryKey: ['master', 'boards'], queryFn: api.master.boards });
  const schoolTypesQuery = useQuery({
    queryKey: ['master', 'school-types'],
    queryFn: api.master.schoolTypes,
  });
  const { stateNameById } = useLocationNames();
  const districtsQuery = useQuery({
    queryKey: ['master', 'districts', 'all'],
    queryFn: () => api.master.districts(),
    enabled: districtId !== '' && resolvedDistrictName === '',
  });
  const currentDistrict = (districtsQuery.data?.items ?? []).find(
    (district) => district.id === districtId,
  );
  const displayDistrict = resolvedDistrictName || currentDistrict?.name || '';
  const displayState =
    resolvedStateName ||
    (currentDistrict ? (stateNameById.get(currentDistrict.state_id) ?? '') : '');

  const saveMutation = useMutation({
    mutationFn: (body: SchoolProfileUpdateRequest) => api.me.school.updateProfile(body),
  });
  const showIdentity = section === 'full' || section === 'identity';
  const showLocation = section === 'full' || section === 'location';
  const showContact = section === 'full' || section === 'contact';

  function buildBody(): SchoolProfileUpdateRequest | null {
    const next: Record<string, string> = {};
    const validateStep = section !== 'full';

    if (showIdentity && name.trim().length === 0) {
      next.name = 'Enter the school name.';
    }

    if (validateStep && showIdentity && schoolTypeId === '') {
      next.school_type_id = 'Choose a school type.';
    }

    if (validateStep && showIdentity && boardId === '') {
      next.board_id = 'Choose the school board.';
    }

    if (validateStep && showLocation && address.trim().length === 0) {
      next.address = 'Enter the school address.';
    }

    if (validateStep && showLocation && pincode.trim() === '') {
      next.pincode = 'Enter the 6-digit school PIN.';
    } else if (validateStep && showLocation && !/^\d{6}$/.test(pincode.trim())) {
      next.pincode = 'Enter a valid 6-digit PIN code.';
    } else if (validateStep && showLocation && pincodeError !== null) {
      next.pincode = pincodeError;
    } else if (validateStep && showLocation && districtId === '') {
      next.pincode = 'Resolve the PIN to lock state and district.';
    }

    if (validateStep && showContact && contactPerson.trim().length === 0) {
      next.contact_person = 'Enter the contact person.';
    }

    if (validateStep && showContact && phone.trim().length === 0) {
      next.phone = 'Enter the contact phone.';
    }

    if (validateStep && showContact && email.trim().length === 0) {
      next.email = 'Enter the contact email.';
    }

    if (establishedYear.trim() !== '') {
      const year = Number(establishedYear);

      if (!Number.isInteger(year) || year < 1800 || year > 2100) {
        next.established_year = 'Enter a year between 1800 and 2100.';
      }
    }

    setErrors(next);

    if (Object.keys(next).length > 0) {
      revealFirstError();
      return null;
    }

    return {
      name: name.trim(),
      ...(contactPerson.trim() === '' ? {} : { contact_person: contactPerson.trim() }),
      ...(phone.trim() === '' ? {} : { phone: phone.trim() }),
      ...(email.trim() === '' ? {} : { email: email.trim() }),
      ...(address.trim() === '' ? {} : { address: address.trim() }),
      ...(pincode.trim() === '' ? {} : { pincode: pincode.trim() }),
      ...(districtId === '' ? {} : { district_id: districtId }),
      ...(schoolTypeId === '' ? {} : { school_type_id: schoolTypeId }),
      ...(boardId === '' ? {} : { board_id: boardId }),
      ...(website.trim() === '' ? {} : { website: website.trim() }),
      ...(establishedYear.trim() === '' ? {} : { established_year: Number(establishedYear) }),
    };
  }

  async function save(): Promise<boolean> {
    if (saving) {
      return false;
    }

    const body = buildBody();

    if (body === null) {
      return false;
    }

    setSaving(true);
    setGeneralError(null);
    setMessage(null);
    const nextSnapshot = snapshot();

    try {
      await saveMutation.mutateAsync(body);
      setSavedSnapshot(nextSnapshot);
      setMessage('School profile saved.');
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(apiFieldErrors(error));
        setGeneralError(error.message);
      } else {
        setGeneralError('The profile could not be saved. Try again.');
      }

      revealFirstError();
      return false;
    } finally {
      setSaving(false);
    }
  }

  useOnboardingSaveExit(async () => {
    const saved = await save();

    if (saved) {
      onSaveExit?.();
    }
  });

  async function handleSave(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const saved = await save();

    if (saved) {
      onSaved?.();
    }
  }

  return (
    <div className="space-y-6">
      {message !== null ? (
        <Alert variant="success" title="Saved">
          {message}
        </Alert>
      ) : null}

      {generalError !== null ? (
        <div ref={errorRef}>
          <Alert variant="error" title="Could not save the profile">
            {generalError}
          </Alert>
        </div>
      ) : null}

      {Object.keys(errors).length > 0 ? (
        <Alert variant="error" title="Check the highlighted fields">
          {Object.keys(errors).length === 1
            ? 'One field needs attention before the profile can be saved.'
            : `${Object.keys(errors).length} fields need attention before the profile can be saved.`}
        </Alert>
      ) : null}

      <Card>
        {hideHeading ? null : (
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">{sectionCopy[section].title}</h2>
            <p className="text-sm text-ink-secondary">
              {sectionCopy[section].description}
              {school.onboarding_version === 2 && school.approval_status === 'approved'
                ? ' Changing the name, board, type, address, district, phone or email reopens verification.'
                : ''}
            </p>
          </CardHeader>
        )}
        <CardContent>
          <form
            ref={formRef}
            className="space-y-7"
            noValidate
            onSubmit={(event) => void handleSave(event)}
          >
            {showIdentity ? (
              <fieldset
                className={
                  section === 'full'
                    ? 'rounded-card border border-line bg-canvas/35 p-4 sm:p-5'
                    : undefined
                }
              >
                {section === 'full' ? (
                  <legend className="px-1.5 text-sm font-semibold text-primary">
                    School identity
                  </legend>
                ) : null}
                <div className="grid gap-5 md:grid-cols-2">
                  <FormField id="school-name" label="School name *" error={errors.name}>
                    <Input
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value);
                        clearError('name');
                      }}
                    />
                  </FormField>

                  <FormField id="school-type" label="School type *" error={errors.school_type_id}>
                    <Select
                      value={schoolTypeId}
                      onChange={(event) => {
                        setSchoolTypeId(event.target.value);
                        clearError('school_type_id');
                      }}
                    >
                      <option value="">Choose a type</option>
                      {(schoolTypesQuery.data?.items ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                      {schoolTypeId !== '' &&
                      !(schoolTypesQuery.data?.items ?? []).some(
                        (item) => item.id === schoolTypeId,
                      ) ? (
                        <option value={schoolTypeId}>
                          {school.school_type ?? 'Current type'} (inactive)
                        </option>
                      ) : null}
                    </Select>
                  </FormField>

                  <FormField id="school-board" label="Board *" error={errors.board_id}>
                    <Select
                      value={boardId}
                      onChange={(event) => {
                        setBoardId(event.target.value);
                        clearError('board_id');
                      }}
                    >
                      <option value="">Choose a board</option>
                      {(boardsQuery.data?.items ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                      {boardId !== '' &&
                      !(boardsQuery.data?.items ?? []).some((item) => item.id === boardId) ? (
                        <option value={boardId}>
                          {school.board ?? 'Current board'} (inactive)
                        </option>
                      ) : null}
                    </Select>
                  </FormField>

                  <FormField id="school-website" label="Website" error={errors.website} optional>
                    <Input
                      value={website}
                      onChange={(event) => {
                        setWebsite(event.target.value);
                        clearError('website');
                      }}
                    />
                  </FormField>

                  <FormField
                    id="school-established-year"
                    label="Established year"
                    error={errors.established_year}
                    optional
                  >
                    <Input
                      inputMode="numeric"
                      value={establishedYear}
                      onChange={(event) => {
                        setEstablishedYear(event.target.value);
                        clearError('established_year');
                      }}
                    />
                  </FormField>
                </div>
              </fieldset>
            ) : null}

            {showLocation ? (
              <fieldset
                className={
                  section === 'full'
                    ? 'rounded-card border border-line bg-canvas/35 p-4 sm:p-5'
                    : undefined
                }
              >
                {section === 'full' ? (
                  <legend className="px-1.5 text-sm font-semibold text-primary">
                    School location
                  </legend>
                ) : null}
                <div className="grid gap-5 md:grid-cols-2">
                  <FormField
                    id="school-address"
                    label="Address *"
                    error={errors.address}
                    className="md:col-span-2"
                  >
                    <Input
                      value={address}
                      onChange={(event) => {
                        setAddress(event.target.value);
                        clearError('address');
                      }}
                    />
                  </FormField>

                  <FormField
                    id="school-pincode"
                    label="PIN code *"
                    error={errors.pincode ?? pincodeError ?? undefined}
                    hint={
                      pincodeHint ??
                      'Enter the 6-digit school PIN. State and district lock from it.'
                    }
                  >
                    <Input
                      inputMode="numeric"
                      maxLength={6}
                      value={pincode}
                      onChange={(event) => {
                        const value = event.target.value.replace(/\D/g, '').slice(0, 6);
                        setPincode(value);
                        setPincodeError(null);
                        setDistrictId('');
                        setResolvedDistrictName('');
                        setResolvedStateName('');
                        setPincodeHint(null);
                        clearError('pincode');
                        clearError('district_id');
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

                  <FormField id="school-state" label="State (locked)">
                    <Input value={displayState} disabled placeholder="Resolved from PIN" />
                  </FormField>

                  <FormField
                    id="school-district"
                    label="District (locked)"
                    error={errors.district_id}
                  >
                    <Input value={displayDistrict} disabled placeholder="Resolved from PIN" />
                  </FormField>
                </div>
              </fieldset>
            ) : null}

            {showContact ? (
              <fieldset
                className={
                  section === 'full'
                    ? 'rounded-card border border-line bg-canvas/35 p-4 sm:p-5'
                    : undefined
                }
              >
                {section === 'full' ? (
                  <legend className="px-1.5 text-sm font-semibold text-primary">
                    Authorized contact
                  </legend>
                ) : null}
                <div className="grid gap-5 md:grid-cols-2">
                  <FormField
                    id="school-contact-person"
                    label="Contact person *"
                    error={errors.contact_person}
                  >
                    <Input
                      value={contactPerson}
                      onChange={(event) => {
                        setContactPerson(event.target.value);
                        clearError('contact_person');
                      }}
                    />
                  </FormField>

                  <FormField id="school-phone" label="Phone *" error={errors.phone}>
                    <Input
                      inputMode="tel"
                      value={phone}
                      onChange={(event) => {
                        setPhone(event.target.value);
                        clearError('phone');
                      }}
                    />
                  </FormField>

                  <FormField id="school-email" label="School email *" error={errors.email}>
                    <Input
                      type="email"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        clearError('email');
                      }}
                    />
                  </FormField>
                </div>
              </fieldset>
            ) : null}

            <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {onBack === undefined ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={onBack}
                  >
                    Back
                  </Button>
                )}
                <Button type="submit" loading={saving} className="min-h-11 w-full sm:w-auto">
                  {submitLabel}
                </Button>
              </div>
              <span
                role="status"
                aria-live="polite"
                className={
                  dirty
                    ? 'text-sm font-semibold text-warning sm:ml-auto'
                    : 'text-sm text-ink-muted sm:ml-auto'
                }
              >
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </span>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
