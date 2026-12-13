'use client';

import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api-client';

export function formatDistrictState(
  districtName: string | null | undefined,
  stateName: string | null | undefined,
): string {
  if (districtName === null || districtName === undefined || districtName === '') {
    return 'Not set';
  }

  if (stateName === null || stateName === undefined || stateName === '') {
    return districtName;
  }

  return `${districtName}, ${stateName}`;
}

export function useLocationNames(): {
  stateNameById: Map<string, string>;
  formatDistrict: (districtId: string | null | undefined, fallbackName?: string | null) => string;
} {
  const statesQuery = useQuery({
    queryKey: ['master', 'states'],
    queryFn: api.master.states,
  });
  const districtsQuery = useQuery({
    queryKey: ['master', 'districts', ''],
    queryFn: () => api.master.districts(),
  });

  const stateNameById = new Map(
    (statesQuery.data?.items ?? []).map((state): [string, string] => [state.id, state.name]),
  );
  const districtById = new Map(
    (districtsQuery.data?.items ?? []).map(
      (district): [string, { name: string; state_id: string }] => [
        district.id,
        { name: district.name, state_id: district.state_id },
      ],
    ),
  );

  function formatDistrict(
    districtId: string | null | undefined,
    fallbackName?: string | null,
  ): string {
    if (districtId === null || districtId === undefined || districtId === '') {
      return fallbackName ?? 'Not set';
    }

    const district = districtById.get(districtId);
    const name = district?.name ?? fallbackName;
    const stateName = district === undefined ? undefined : stateNameById.get(district.state_id);

    return formatDistrictState(name, stateName);
  }

  return { stateNameById, formatDistrict };
}
