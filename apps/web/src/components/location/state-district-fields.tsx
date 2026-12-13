'use client';

import { useQuery } from '@tanstack/react-query';

import { FormField } from '@/components/ui/form-field';
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select';
import { api } from '@/lib/api-client';

export function useStateDistrictOptions(stateId: string): {
  stateOptions: SearchableSelectOption[];
  districtOptions: SearchableSelectOption[];
  statesLoading: boolean;
  districtsLoading: boolean;
} {
  const statesQuery = useQuery({
    queryKey: ['master', 'states'],
    queryFn: api.master.states,
  });
  const districtsQuery = useQuery({
    queryKey: ['master', 'districts', stateId],
    queryFn: () => api.master.districts(stateId === '' ? undefined : stateId),
  });

  return {
    stateOptions: (statesQuery.data?.items ?? []).map((state) => ({
      value: state.id,
      label: state.name,
    })),
    districtOptions: (districtsQuery.data?.items ?? []).map((district) => ({
      value: district.id,
      label: district.name,
    })),
    statesLoading: statesQuery.isLoading,
    districtsLoading: districtsQuery.isLoading,
  };
}

interface StateDistrictFieldsProps {
  idPrefix: string;
  stateId: string;
  districtId: string;
  onStateChange: (value: string) => void;
  onDistrictChange: (value: string) => void;
  allowAll?: boolean;
  required?: boolean;
  disabled?: boolean;
  stateError?: string;
  districtError?: string;
}

export function StateDistrictFields({
  idPrefix,
  stateId,
  districtId,
  onStateChange,
  onDistrictChange,
  allowAll = false,
  required = false,
  disabled = false,
  stateError,
  districtError,
}: StateDistrictFieldsProps) {
  const { stateOptions, districtOptions, districtsLoading } = useStateDistrictOptions(stateId);
  const hasState = stateId !== '';
  const stateLabel = required ? 'State *' : 'State';
  const districtLabel = required ? 'District *' : 'District';

  return (
    <>
      <FormField id={`${idPrefix}-state`} label={stateLabel} error={stateError}>
        <SearchableSelect
          value={stateId}
          onChange={onStateChange}
          disabled={disabled}
          options={[
            { value: '', label: allowAll ? 'All states' : 'Choose a state' },
            ...stateOptions,
          ]}
          placeholder={allowAll ? 'Any state' : 'Choose a state'}
          searchPlaceholder="Search states"
          emptyMessage="No states match your search."
        />
      </FormField>

      <FormField id={`${idPrefix}-district`} label={districtLabel} error={districtError}>
        <SearchableSelect
          value={districtId}
          onChange={onDistrictChange}
          disabled={disabled || !hasState}
          options={
            hasState
              ? [
                  { value: '', label: allowAll ? 'All districts' : 'Choose a district' },
                  ...districtOptions,
                ]
              : []
          }
          placeholder={
            hasState ? (allowAll ? 'Any district' : 'Choose a district') : 'Select a state first'
          }
          searchPlaceholder={districtsLoading ? 'Loading districts' : 'Search districts'}
          emptyMessage={
            districtsLoading ? 'Loading districts…' : 'No districts match your search.'
          }
        />
      </FormField>
    </>
  );
}

export function usePincodeOptions(districtId: string): {
  areaOptions: SearchableSelectOption[];
  areasLoading: boolean;
  areasError: boolean;
} {
  const pincodesQuery = useQuery({
    queryKey: ['master', 'pincodes', districtId],
    queryFn: () => api.master.pincodesByDistrict(districtId),
    enabled: districtId !== '',
  });

  return {
    areaOptions: (pincodesQuery.data?.items ?? []).map((item) => ({
      value: item.pincode,
      label:
        item.locality_name === null || item.locality_name === ''
          ? item.pincode
          : `${item.locality_name} (${item.pincode})`,
    })),
    areasLoading: pincodesQuery.isLoading,
    areasError: pincodesQuery.isError,
  };
}

interface StateDistrictAreaFieldsProps {
  idPrefix: string;
  stateId: string;
  districtId: string;
  areaValue: string;
  onStateChange: (value: string) => void;
  onDistrictChange: (value: string) => void;
  onAreaChange: (value: string) => void;
  allowAll?: boolean;
  launchedOnly?: boolean;
  required?: boolean;
  disabled?: boolean;
  stateError?: string;
  districtError?: string;
  areaError?: string;
  areaHint?: string;
}

export function StateDistrictAreaFields({
  idPrefix,
  stateId,
  districtId,
  areaValue,
  onStateChange,
  onDistrictChange,
  onAreaChange,
  allowAll = false,
  launchedOnly = true,
  required = false,
  disabled = false,
  stateError,
  districtError,
  areaError,
  areaHint,
}: StateDistrictAreaFieldsProps) {
  const statesQuery = useQuery({ queryKey: ['master', 'states'], queryFn: api.master.states });
  const districtsQuery = useQuery({
    queryKey: ['master', 'districts', stateId],
    queryFn: () => api.master.districts(stateId === '' ? undefined : stateId),
  });
  const { areaOptions, areasLoading, areasError } = usePincodeOptions(districtId);

  const states = statesQuery.data?.items ?? [];
  const stateNameById = new Map(states.map((state) => [state.id, state.name]));
  const districts = districtsQuery.data?.items ?? [];

  const visibleDistricts = launchedOnly
    ? districts.filter(
        (district) =>
          district.is_launched !== false || stateNameById.get(district.state_id) === 'Delhi',
      )
    : districts;
  const districtOptions: SearchableSelectOption[] = visibleDistricts.map((district) => ({
    value: district.id,
    label: district.name,
  }));

  const currentDistrict = districts.find((district) => district.id === districtId);

  if (
    districtId !== '' &&
    currentDistrict !== undefined &&
    !districtOptions.some((option) => option.value === districtId)
  ) {
    districtOptions.unshift({
      value: currentDistrict.id,
      label: `${currentDistrict.name} (not launched)`,
    });
  }

  const areaOptionsWithCurrent =
    areaValue !== '' && !areaOptions.some((option) => option.value === areaValue)
      ? [{ value: areaValue, label: areaValue }, ...areaOptions]
      : areaOptions;

  const hasState = stateId !== '';
  const hasDistrict = districtId !== '';

  return (
    <>
      <FormField
        id={`${idPrefix}-state`}
        label={required ? 'State *' : 'State'}
        error={stateError}
      >
        <SearchableSelect
          value={stateId}
          onChange={onStateChange}
          disabled={disabled}
          options={[
            { value: '', label: allowAll ? 'All states' : 'Choose a state' },
            ...states.map((state) => ({ value: state.id, label: state.name })),
          ]}
          placeholder={allowAll ? 'Any state' : 'Choose a state'}
          searchPlaceholder={statesQuery.isLoading ? 'Loading states' : 'Search states'}
          emptyMessage={
            statesQuery.isLoading ? 'Loading states…' : 'No states match your search.'
          }
        />
      </FormField>

      <FormField
        id={`${idPrefix}-district`}
        label={required ? 'District *' : 'District'}
        error={districtError}
      >
        <SearchableSelect
          value={districtId}
          onChange={onDistrictChange}
          disabled={disabled || !hasState}
          options={
            hasState
              ? [{ value: '', label: allowAll ? 'All districts' : 'Choose a district' }, ...districtOptions]
              : []
          }
          placeholder={
            hasState ? (allowAll ? 'Any district' : 'Choose a district') : 'Select a state first'
          }
          searchPlaceholder={
            districtsQuery.isLoading ? 'Loading districts' : 'Search districts'
          }
          emptyMessage={
            districtsQuery.isLoading
              ? 'Loading districts…'
              : 'No launched districts match your search.'
          }
        />
      </FormField>

      <FormField
        id={`${idPrefix}-area`}
        label={required ? 'Area / PIN *' : 'Area / PIN'}
        error={areaError}
        hint={areaHint}
      >
        <SearchableSelect
          value={areaValue}
          onChange={onAreaChange}
          disabled={disabled || !hasDistrict}
          options={
            hasDistrict
              ? [
                  { value: '', label: allowAll ? 'All areas' : 'Choose an area' },
                  ...areaOptionsWithCurrent,
                ]
              : []
          }
          placeholder={
            hasDistrict
              ? areasLoading
                ? 'Loading areas'
                : allowAll
                  ? 'Any area'
                  : 'Choose an area'
              : 'Select a district first'
          }
          searchPlaceholder={areasLoading ? 'Loading areas' : 'Search area or PIN'}
          emptyMessage={
            areasError
              ? 'Could not load areas. Try again.'
              : areasLoading
                ? 'Loading areas…'
                : 'No areas for this district.'
          }
        />
      </FormField>
    </>
  );
}
