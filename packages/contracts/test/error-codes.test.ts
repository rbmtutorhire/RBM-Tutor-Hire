import { describe, expect, it } from 'vitest';

import {
  ACTIVE_ERROR_CODES,
  ERROR_STATUS,
  INACTIVE_ERROR_CODES,
  isActiveErrorCode,
  type ErrorCode,
} from '../src/error-codes.js';

describe('error registry', () => {
  it('matches the contract registry', () => {
    expect(Object.keys(ERROR_STATUS)).toHaveLength(101);
    expect(ACTIVE_ERROR_CODES).toHaveLength(97);
    expect(INACTIVE_ERROR_CODES).toHaveLength(4);
  });

  it('partitions every registered code', () => {
    const registered = new Set<ErrorCode>(Object.keys(ERROR_STATUS) as ErrorCode[]);
    const listed = new Set<ErrorCode>([...ACTIVE_ERROR_CODES, ...INACTIVE_ERROR_CODES]);

    expect(listed).toEqual(registered);
  });

  it('does not accept retired or removed codes as active', () => {
    expect(isActiveErrorCode('AUTH_PROVIDER_ERROR')).toBe(false);
    expect(isActiveErrorCode('PAYOUT_GUARD_BLOCKED')).toBe(false);
    expect(isActiveErrorCode('VALIDATION_ERROR')).toBe(true);
  });
});
