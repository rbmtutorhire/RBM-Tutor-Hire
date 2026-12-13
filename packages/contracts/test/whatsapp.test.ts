import { describe, expect, it } from 'vitest';

import {
  whatsappCampaignActionSchema,
  whatsappCampaignCreateSchema,
  whatsappCampaignSchema,
  whatsappTemplateCreateSchema,
} from '../src/whatsapp.js';

const base = {
  name: 'order_update',
  language: 'en_US',
  category: 'UTILITY',
  body: 'Hello.',
};

function fieldPaths(input: unknown): string[] {
  const result = whatsappTemplateCreateSchema.safeParse(input);

  if (result.success) {
    return [];
  }

  return result.error.issues.map((issue) => issue.path.join('.'));
}

describe('whatsapp template button contracts', () => {
  it('accepts all supported button types', () => {
    const result = whatsappTemplateCreateSchema.safeParse({
      ...base,
      buttons: [
        {
          type: 'URL',
          text: 'Track order',
          url: 'https://example.com/track/{{1}}',
          example: 'A123',
        },
        { type: 'URL', text: 'Help', url: 'https://example.com/help' },
        { type: 'PHONE_NUMBER', text: 'Call us', phone_number: '+919876543210' },
        { type: 'COPY_CODE', example: 'SAVE20' },
        { type: 'QUICK_REPLY', text: 'Stop Promos' },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('enforces the total and per-type button caps', () => {
    const quickReplies = Array.from({ length: 11 }, (_, index) => ({
      type: 'QUICK_REPLY' as const,
      text: `Option ${index + 1}`,
    }));

    expect(fieldPaths({ ...base, buttons: quickReplies })).toContain('buttons');
    expect(
      fieldPaths({
        ...base,
        buttons: [1, 2, 3].map((index) => ({
          type: 'URL' as const,
          text: `Open ${index}`,
          url: `https://example.com/${index}`,
        })),
      }),
    ).toContain('buttons');
    expect(
      fieldPaths({
        ...base,
        buttons: [
          { type: 'PHONE_NUMBER', text: 'Sales', phone_number: '+919876543210' },
          { type: 'PHONE_NUMBER', text: 'Support', phone_number: '+919876543211' },
        ],
      }),
    ).toContain('buttons');
    expect(
      fieldPaths({
        ...base,
        buttons: [
          { type: 'COPY_CODE', example: 'SAVE20' },
          { type: 'COPY_CODE', example: 'SAVE30' },
        ],
      }),
    ).toContain('buttons');
  });

  it('keeps quick replies and action buttons contiguous', () => {
    const paths = fieldPaths({
      ...base,
      buttons: [
        { type: 'QUICK_REPLY', text: 'One' },
        { type: 'URL', text: 'Open', url: 'https://example.com' },
        { type: 'QUICK_REPLY', text: 'Two' },
      ],
    });

    expect(paths).toContain('buttons.2.type');
  });

  it('requires one trailing URL variable with an example', () => {
    expect(
      fieldPaths({
        ...base,
        buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/{{1}}' }],
      }),
    ).toContain('buttons.0.example');

    expect(
      fieldPaths({
        ...base,
        buttons: [
          {
            type: 'URL',
            text: 'Open',
            url: 'https://example.com/{{1}}/details',
            example: 'order',
          },
        ],
      }),
    ).toContain('buttons.0.url');

    expect(
      fieldPaths({
        ...base,
        buttons: [
          {
            type: 'URL',
            text: 'Open',
            url: '{{1}}',
            example: 'https://example.com/order',
          },
        ],
      }),
    ).toContain('buttons.0.url');
  });

  it('rejects an invalid phone number and an overlong copy code', () => {
    expect(
      fieldPaths({
        ...base,
        buttons: [{ type: 'PHONE_NUMBER', text: 'Call', phone_number: '12ab' }],
      }),
    ).toContain('buttons.0.phone_number');

    expect(
      fieldPaths({
        ...base,
        buttons: [{ type: 'COPY_CODE', example: 'C'.repeat(21) }],
      }),
    ).toContain('buttons.0.example');
  });
});

const campaignBase = {
  name: 'December price list',
  template_id: '00000000-0000-4000-8000-000000000001',
  audience: { type: 'all' as const },
};

function campaignFieldPaths(input: unknown): string[] {
  const result = whatsappCampaignCreateSchema.safeParse(input);

  if (result.success) {
    return [];
  }

  return result.error.issues.map((issue) => issue.path.join('.'));
}

describe('whatsapp campaign contracts', () => {
  it('accepts body and URL-button mappings', () => {
    const result = whatsappCampaignCreateSchema.safeParse({
      ...campaignBase,
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 1, value: 'A123' }],
      include_non_opt_in: true,
      scheduled_at: '2026-12-13T04:30:00Z',
    });

    expect(result.success).toBe(true);
  });

  it('rejects repeated or non-contiguous body positions', () => {
    expect(
      campaignFieldPaths({
        ...campaignBase,
        variables: [
          { position: 1, source: 'fixed', value: 'One' },
          { position: 1, source: 'fixed', value: 'Two' },
        ],
      }),
    ).toContain('variables');

    expect(
      campaignFieldPaths({
        ...campaignBase,
        variables: [{ position: 2, source: 'fixed', value: 'Two' }],
      }),
    ).toContain('variables');
  });

  it('rejects duplicate, out-of-range or whitespace URL-button values', () => {
    expect(
      campaignFieldPaths({
        ...campaignBase,
        button_variables: [
          { button_index: 0, value: 'A123' },
          { button_index: 0, value: 'B456' },
        ],
      }),
    ).toContain('button_variables');

    expect(
      campaignFieldPaths({
        ...campaignBase,
        button_variables: [{ button_index: 10, value: 'A123' }],
      }),
    ).toContain('button_variables.0.button_index');

    expect(
      campaignFieldPaths({
        ...campaignBase,
        button_variables: [{ button_index: 0, value: 'A 123' }],
      }),
    ).toContain('button_variables.0.value');
  });

  it('requires scheduled_at for start and reschedule', () => {
    expect(whatsappCampaignActionSchema.safeParse({ action: 'start' }).success).toBe(false);
    expect(whatsappCampaignActionSchema.safeParse({ action: 'reschedule' }).success).toBe(false);
    expect(whatsappCampaignActionSchema.safeParse({ action: 'unschedule' }).success).toBe(true);
    expect(
      whatsappCampaignActionSchema.safeParse({
        action: 'start',
        scheduled_at: '2026-12-13T04:30:00Z',
      }).success,
    ).toBe(true);
  });

  it('parses a campaign projection with totals', () => {
    const result = whatsappCampaignSchema.safeParse({
      campaign_id: '00000000-0000-4000-8000-000000000002',
      name: 'December price list',
      status: 'running',
      template_id: '00000000-0000-4000-8000-000000000001',
      template_name: 'order_update_v2',
      language: 'en_US',
      scheduled_at: '2026-12-13T04:30:00Z',
      started_at: '2026-12-13T04:30:02Z',
      completed_at: null,
      paused_reason: null,
      paused_at: null,
      waiting_reason: null,
      retry_count: 0,
      totals: {
        queued: 120,
        sent: 1120,
        delivered: 1090,
        read: 402,
        failed: 18,
        cancelled: 0,
        frequency_capped: 0,
        replied: 37,
      },
      audience_preview: {
        total: 1258,
        suppressed_excluded: 4,
        frequency_capped: 12,
        ignored_excluded: 9,
        non_opt_in: 940,
      },
    });

    expect(result.success).toBe(true);
  });
});
