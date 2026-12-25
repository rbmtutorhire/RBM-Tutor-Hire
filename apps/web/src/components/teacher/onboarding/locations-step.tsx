'use client';

import type { MeResponse } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  areaNotLaunchedMessage,
  pincodeErrorMessage,
  usePincodeResolution,
} from '@/components/location/use-pincode-resolution';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import {
  nextTeacherOnboardingStep,
  previousTeacherOnboardingStep,
  teacherOnboardingPath,
} from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const next = nextTeacherOnboardingStep('locations');
const previous = previousTeacherOnboardingStep('locations');

function revealMessage(id: string, focusId?: string): void {
  window.setTimeout(() => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (focusId !== undefined) {
      document.getElementById(focusId)?.focus({ preventScroll: true });
    }
  }, 0);
}

export function LocationsStep() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const statesQuery = useQuery({ queryKey: ['master', 'states'], queryFn: api.master.states });
  const districtsQuery = useQuery({
    queryKey: ['master', 'districts', 'launched'],
    queryFn: () => api.master.districts(undefined, { launchedOnly: true }),
  });
  const teacher = meQuery.data?.teacher;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedStateId, setExpandedStateId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [homePincode, setHomePincode] = useState('');
  const [homeDistrictName, setHomeDistrictName] = useState('');
  const [homeStateName, setHomeStateName] = useState('');
  const [pincodeHint, setPincodeHint] = useState<string | null>(null);
  const [pincodeError, setPincodeError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const initializedFor = useRef<string | null>(null);
  const pincodeLookup = usePincodeResolution(homePincode);

  useEffect(() => {
    if (teacher === undefined || initializedFor.current === teacher.teacher_id) {
      return;
    }

    initializedFor.current = teacher.teacher_id;
    setSelectedIds(teacher.districts.map((district) => district.id));
    setHomeAddress(teacher.address ?? '');
    setHomePincode(teacher.home_pincode ?? '');
    setExpandedStateId(teacher.districts[0]?.state_id ?? null);
  }, [teacher]);

  useEffect(() => {
    const result = pincodeLookup.result;
    if (result === undefined) {
      return;
    }

    setHomeDistrictName(result.district.name);
    setHomeStateName(result.state.name);
    setPincodeError(null);
    setPincodeHint(
      result.is_launched
        ? `${result.locality_name ? result.locality_name + ', ' : ''}${result.district.name}, ${result.state.name}.`
        : areaNotLaunchedMessage(result.district.name),
    );
    setExpandedStateId(result.state.id);
    setSelectedIds((current) =>
      !result.is_launched || current.includes(result.district.id) || current.length >= 10
        ? current
        : [...current, result.district.id],
    );
  }, [pincodeLookup.result]);

  useEffect(() => {
    const error = pincodeLookup.error;
    if (error === null || error === undefined) {
      return;
    }

    setPincodeError(pincodeErrorMessage(error, homePincode.trim()));
    setHomeDistrictName('');
    setHomeStateName('');
    setPincodeHint(null);
    revealMessage('home-pincode-error', 'home-pincode');
  }, [pincodeLookup.error, homePincode]);

  const mutation = useMutation({
    mutationFn: api.teacher.updateLocations,
    onSuccess: (data) => {
      queryClient.setQueryData<MeResponse>(['me'], (current) =>
        current === undefined ? current : { ...current, teacher: data },
      );
    },
  });

  function showValidationError(message: string, focusId?: string): void {
    setValidationError(message);
    revealMessage('locations-validation-error', focusId);
  }

  useEffect(() => {
    if (!mutation.isError) {
      return;
    }

    revealMessage('locations-save-error');
  }, [mutation.isError]);

  async function persist(destination: 'next' | 'dashboard') {
    if (mutation.isPending) {
      return;
    }

    if (selectedIds.length === 0) {
      showValidationError('Choose at least one district before continuing.', 'district-search');
      return;
    }

    const trimmedAddress = homeAddress.trim();
    if (trimmedAddress === '') {
      showValidationError('Enter your home address.', 'home-address');
      return;
    }

    const trimmedPincode = homePincode.trim();
    if (trimmedPincode === '') {
      showValidationError('Enter the 6-digit home PIN.', 'home-pincode');
      return;
    }

    if (!/^\d{6}$/.test(trimmedPincode)) {
      showValidationError('Enter a valid 6-digit home PIN.', 'home-pincode');
      return;
    }

    if (pincodeError !== null) {
      showValidationError(pincodeError, 'home-pincode');
      return;
    }

    if (pincodeLookup.result === undefined) {
      showValidationError('Resolve the home PIN to lock state and district.', 'home-pincode');
      return;
    }

    setValidationError(null);

    try {
      await mutation.mutateAsync({
        district_ids: selectedIds,
        home_pincode: trimmedPincode,
        address: trimmedAddress,
      });
    } catch {
      return;
    }

    if (destination === 'dashboard' || next === null) {
      router.push('/teacher');
      return;
    }

    router.push(teacherOnboardingPath(next));
  }

  useOnboardingSaveExit(async () => persist('dashboard'));

  function toggle(id: string): void {
    setValidationError(null);

    if (!selectedIds.includes(id) && selectedIds.length >= 10) {
      return;
    }

    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  if (meQuery.isLoading || statesQuery.isLoading || districtsQuery.isLoading) {
    return <PageLoader label="Loading locations" />;
  }

  if (
    meQuery.isError ||
    statesQuery.isError ||
    districtsQuery.isError ||
    teacher === undefined ||
    statesQuery.data === undefined ||
    districtsQuery.data === undefined
  ) {
    return (
      <Alert variant="error" title="Could not load locations">
        Refresh the page and try again.
      </Alert>
    );
  }

  const states = statesQuery.data.items;
  const districts = districtsQuery.data.items;
  const districtById = new Map(districts.map((district) => [district.id, district]));
  const query = search.trim().toLowerCase();
  const atLimit = selectedIds.length >= 10;

  const groups = states
    .map((state) => {
      const items = districts.filter((district) => {
        if (district.state_id !== state.id) {
          return false;
        }

        if (query.length === 0) {
          return true;
        }

        return (
          district.name.toLowerCase().includes(query) || state.name.toLowerCase().includes(query)
        );
      });

      return { state, items };
    })
    .filter((group) => group.items.length > 0);

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold text-ink">Where can you commute?</h2>
        <p className="text-sm leading-6 text-ink-secondary">
          Choose 1 to 10 districts. {selectedIds.length} of 10 selected.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Home location</h3>
            <p className="text-sm leading-6 text-ink-secondary">
              Enter your home address and 6-digit home PIN. State and district are resolved and
              locked from the PIN.
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField id="home-address" label="Address" required className="sm:col-span-2">
              <Input
                value={homeAddress}
                onChange={(event) => setHomeAddress(event.target.value)}
                placeholder="House or flat, street, locality"
              />
            </FormField>
            <FormField
              id="home-pincode"
              label="Home PIN code"
              required
              error={pincodeError ?? undefined}
              hint={pincodeHint ?? 'Enter the 6-digit PIN for your home address.'}
            >
              <Input
                inputMode="numeric"
                maxLength={6}
                value={homePincode}
                onChange={(event) => {
                  const value = event.target.value.replace(/\D/g, '').slice(0, 6);
                  setHomePincode(value);
                  setPincodeError(null);
                  setHomeDistrictName('');
                  setHomeStateName('');
                  setPincodeHint(null);
                }}
                onBlur={() => {
                  const pin = homePincode.trim();
                  if (pin === '') {
                    setPincodeError('Enter the 6-digit home PIN.');
                    setPincodeHint(null);
                    revealMessage('home-pincode-error', 'home-pincode');
                    return;
                  }
                  if (!/^\d{6}$/.test(pin)) {
                    setPincodeError('Enter a valid 6-digit PIN.');
                    setPincodeHint(null);
                    revealMessage('home-pincode-error', 'home-pincode');
                    return;
                  }
                  void pincodeLookup.refetch();
                }}
                placeholder="e.g. 110001"
              />
            </FormField>
            <FormField id="home-state" label="State (locked)">
              <Input value={homeStateName} disabled placeholder="Resolved from PIN" />
            </FormField>
            <FormField id="home-district" label="District (locked)">
              <Input value={homeDistrictName} disabled placeholder="Resolved from PIN" />
            </FormField>
          </div>
        </div>
        {validationError !== null ? (
          <div id="locations-validation-error">
            <Alert variant="error" title="Could not continue">
              {validationError}
            </Alert>
          </div>
        ) : null}

        {mutation.isError ? (
          <div id="locations-save-error">
            <Alert variant="error" title="Could not save locations">
              {mutation.error instanceof Error ? mutation.error.message : 'Try again.'}
            </Alert>
          </div>
        ) : null}

        {selectedIds.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Selected districts</h3>
            <ul className="flex flex-wrap gap-2">
              {selectedIds.map((id) => {
                const district = districtById.get(id);

                if (district === undefined) {
                  return null;
                }

                return (
                  <li key={id}>
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-3 text-sm font-medium text-accent-text hover:bg-accent/20"
                      onClick={() => toggle(id)}
                      aria-label={`Remove ${district.name}`}
                    >
                      {district.name}
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="district-search">Search districts or states</Label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
            />
            <Input
              id="district-search"
              type="search"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by district or state"
              aria-describedby="district-search-hint"
            />
          </div>
          <p id="district-search-hint" className="text-xs text-ink-muted">
            Type to filter the list.
          </p>
        </div>

        {atLimit ? (
          <p className="text-sm text-ink-secondary">
            You have reached the 10-district limit. Remove a district to choose another.
          </p>
        ) : null}

        {groups.length === 0 ? (
          <p className="rounded-control border border-dashed border-line p-4 text-sm text-ink-secondary">
            No districts match “{search.trim()}”.
          </p>
        ) : query.length > 0 ? (
          <div className="space-y-5">
            {groups.map(({ state, items }) => (
              <fieldset key={state.id} className="space-y-3">
                <legend className="text-sm font-semibold text-ink">{state.name}</legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((district) => {
                    const checked = selectedIds.includes(district.id);

                    return (
                      <label
                        key={district.id}
                        className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="size-5 shrink-0 accent-primary"
                          checked={checked}
                          disabled={!checked && atLimit}
                          onChange={() => toggle(district.id)}
                        />
                        {district.name}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {groups.map(({ state, items }) => {
              const open = expandedStateId === state.id;
              const selectedInState = items.filter((district) =>
                selectedIds.includes(district.id),
              ).length;

              return (
                <section
                  key={state.id}
                  className="overflow-hidden rounded-control border border-line"
                  aria-label={`Districts in ${state.name}`}
                >
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle"
                    aria-expanded={open}
                    onClick={() => setExpandedStateId(open ? null : state.id)}
                  >
                    <span>
                      <span className="block text-sm font-semibold text-ink">{state.name}</span>
                      <span className="mt-0.5 block text-xs text-ink-secondary">
                        {items.length} {items.length === 1 ? 'district' : 'districts'} ·{' '}
                        {selectedInState} selected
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
                    <div className="grid gap-2 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
                      {items.map((district) => {
                        const checked = selectedIds.includes(district.id);

                        return (
                          <label
                            key={district.id}
                            className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-sm"
                          >
                            <input
                              type="checkbox"
                              className="size-5 shrink-0 accent-primary"
                              checked={checked}
                              disabled={!checked && atLimit}
                              onChange={() => toggle(district.id)}
                            />
                            {district.name}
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

        <OnboardingActions
          previous={previous}
          primaryLabel="Save and continue"
          primaryLoading={mutation.isPending}
          primaryDisabled={selectedIds.length === 0}
          hint={
            selectedIds.length === 0
              ? 'Choose at least one district.'
              : 'Select up to 10 districts you can travel to.'
          }
          onPrimary={() => void persist('next')}
        />
      </CardContent>
    </Card>
  );
}
