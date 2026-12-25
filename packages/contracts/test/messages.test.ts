import { describe, expect, it } from 'vitest';

import {
  adminMessageCreateRequestSchema,
  adminMessageInboxItemSchema,
  adminMessageListQuerySchema,
  messageSchema,
  schoolMessageCreateRequestSchema,
} from '../src/index.js';

const uuid = '11111111-1111-4111-8111-111111111111';
const candidateId = '22222222-2222-4222-8222-222222222222';

describe('message contracts', () => {
  it('requires a candidate for teacher-targeted admin messages', () => {
    expect(
      adminMessageCreateRequestSchema.safeParse({
        requirement_id: uuid,
        to_role: 'teacher',
        message: 'Hello',
      }).success,
    ).toBe(false);
    expect(
      adminMessageCreateRequestSchema.safeParse({
        requirement_id: uuid,
        requirement_teacher_id: candidateId,
        to_role: 'teacher',
        message: 'Hello',
      }).success,
    ).toBe(true);
    expect(
      adminMessageCreateRequestSchema.safeParse({
        requirement_id: uuid,
        to_role: 'school',
        message: 'Hello',
      }).success,
    ).toBe(true);
  });

  it('validates school message audience and body', () => {
    expect(
      schoolMessageCreateRequestSchema.safeParse({
        to_role: 'teacher',
        message: 'Hello',
      }).success,
    ).toBe(true);
    expect(
      schoolMessageCreateRequestSchema.safeParse({
        to_role: 'school',
        message: 'Hello',
      }).success,
    ).toBe(false);
    for (const message of ['', '   ', 'x'.repeat(2001)]) {
      expect(
        schoolMessageCreateRequestSchema.safeParse({
          to_role: 'admin',
          message,
        }).success,
      ).toBe(false);
    }
  });

  it('parses list queries and the Message projection', () => {
    expect(
      adminMessageListQuerySchema.safeParse({
        requirement_id: uuid,
        requirement_teacher_id: candidateId,
      }).success,
    ).toBe(true);
    expect(
      adminMessageListQuerySchema.safeParse({
        requirement_teacher_id: candidateId,
      }).success,
    ).toBe(false);

    expect(
      messageSchema.safeParse({
        id: uuid,
        requirement_id: uuid,
        requirement_teacher_id: null,
        to_role: 'school',
        sent_by: uuid,
        message_body: '  keep whitespace  ',
        sent_at: '2026-01-01T00:00:00.000Z',
        seen_at: null,
      }).success,
    ).toBe(true);
    const inboxItem = {
      requirement_teacher_id: candidateId,
      thread_kind: 'candidate',
      requirement: { id: uuid, title: 'Maths teacher', status: 'open' },
      school: { id: uuid, name: 'Example School' },
      teacher: { id: uuid, teacher_code: 'RBT0001', full_name: 'Priya Sharma' },
      last_message_preview: 'Hello',
      last_message_at: '2026-01-01T00:00:00.000Z',
      last_message_to_role: 'admin',
      unread_count: 1,
    };
    expect(adminMessageInboxItemSchema.safeParse(inboxItem).success).toBe(true);
    expect(
      adminMessageInboxItemSchema.safeParse({
        ...inboxItem,
        requirement_teacher_id: null,
        thread_kind: 'requirement',
        teacher: null,
      }).success,
    ).toBe(true);
    expect(
      adminMessageInboxItemSchema.safeParse({
        ...inboxItem,
        requirement_teacher_id: undefined,
      }).success,
    ).toBe(false);

    expect(
      messageSchema.safeParse({
        id: 'not-a-uuid',
        requirement_id: uuid,
        requirement_teacher_id: null,
        to_role: 'school',
        sent_by: uuid,
        message_body: 'Hello',
        sent_at: '2026-01-01T00:00:00.000Z',
        seen_at: null,
      }).success,
    ).toBe(false);
  });
});
