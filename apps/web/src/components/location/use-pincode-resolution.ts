'use client';

import { useQuery } from '@tanstack/react-query';

import { ApiError, api } from '@/lib/api-client';

export function isCompletePincode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

export function pinNotFoundMessage(pincode: string): string {
  return `We couldn't find PIN code ${pincode}. Check the 6 digits and try again.`;
}

export function areaNotLaunchedMessage(districtName: string): string {
  return `We are not launched in ${districtName} yet.`;
}

export function pincodeErrorMessage(error: unknown, pincode: string): string {
  if (error instanceof ApiError && error.code === 'NOT_FOUND') {
    return error.message;
  }

  if (error instanceof ApiError && error.code === 'VALIDATION_ERROR' && error.message !== '') {
    return error.message;
  }

  return pinNotFoundMessage(pincode);
}

export function usePincodeResolution(pincode: string) {
  const pin = pincode.trim();
  const complete = isCompletePincode(pin);

  const query = useQuery({
    queryKey: ['master', 'pincode', pin],
    queryFn: () => api.master.pincode(pin),
    enabled: complete,
    retry: false,
  });

  return {
    complete,
    result: query.data,
    error: query.error,
    isResolving: query.isFetching,
    refetch: query.refetch,
  };
}
