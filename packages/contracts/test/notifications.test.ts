import { describe, expect, it } from 'vitest';

import {
  notificationHistoryItemSchema,
  notificationHistoryListQuerySchema,
  notificationHistoryListResponseSchema,
  notificationReadAllResponseSchema,
} from '../src/index.js';

const uuid = '11111111-1111-4111-8111-111111111111';

const validItem = {
  id: uuid,
  channel: 'in_app',
  template_key: 'teacher_new_request',
  title: 'New teaching request',
  body: 'Rendered body',
  deep_link: '/teacher/requests/22222222-2222-4222-8222-222222222222',
  status: 'sent',
  sent_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  read_at: null,
};

describe('notification history contracts', () => {
  it('accepts rendered history items with relative or null deep links', () => {
    expect(notificationHistoryItemSchema.safeParse(validItem).success).toBe(true);
    expect(notificationHistoryItemSchema.safeParse({ ...validItem, deep_link: null }).success).toBe(
      true,
    );
    expect(
      notificationHistoryItemSchema.safeParse({ ...validItem, status: 'delivered' }).success,
    ).toBe(true);
  });

  it('rejects absolute, scheme-relative and missing deep links', () => {
    for (const deep_link of [
      'https://example.com/teacher/requests/x',
      '//example.com/teacher/requests/x',
      'javascript:alert(1)',
      undefined,
    ]) {
      expect(notificationHistoryItemSchema.safeParse({ ...validItem, deep_link }).success).toBe(
        false,
      );
    }
  });

  it('rejects non-history channels and statuses', () => {
    expect(
      notificationHistoryItemSchema.safeParse({ ...validItem, channel: 'email' }).success,
    ).toBe(false);
    expect(
      notificationHistoryItemSchema.safeParse({ ...validItem, status: 'pending' }).success,
    ).toBe(false);
  });

  it('defaults and bounds history pagination', () => {
    expect(notificationHistoryListQuerySchema.parse({})).toEqual({ page: 1, limit: 50 });

    for (const query of [
      { page: 0 },
      { page: 1.5 },
      { limit: 0 },
      { limit: 201 },
      { page: 'abc' },
    ]) {
      expect(notificationHistoryListQuerySchema.safeParse(query).success).toBe(false);
    }
  });

  it('validates history list and read-all response shapes', () => {
    expect(
      notificationHistoryListResponseSchema.safeParse({
        items: [validItem],
        pagination: { page: 1, limit: 50, total: 1, total_pages: 1 },
        unread_count: 1,
      }).success,
    ).toBe(true);
    expect(
      notificationReadAllResponseSchema.safeParse({ updated_count: 0, unread_count: 0 }).success,
    ).toBe(true);
    expect(
      notificationReadAllResponseSchema.safeParse({ updated_count: -1, unread_count: 0 }).success,
    ).toBe(false);
  });
});
