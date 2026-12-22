import { describe, expect, it } from 'vitest';

import {
  whatsappCampaignActionSchema,
  whatsappCampaignCreateSchema,
  whatsappCampaignDetailSchema,
  whatsappCampaignSchema,
  whatsappContactCreateSchema,
  whatsappConversationMessageSendSchema,
  whatsappInboxEventSchema,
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

describe('whatsapp contact create contract', () => {
  it('trims the name, lower-cases nothing and defaults opt-in to false', () => {
    const result = whatsappContactCreateSchema.safeParse({
      phone_e164: '+919812345678',
      full_name: '  Asha Sharma  ',
      tags: ['Lead'],
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data).toEqual({
        phone_e164: '+919812345678',
        full_name: 'Asha Sharma',
        tags: ['Lead'],
        opt_in: false,
      });
    }
  });

  it('requires a name and an E.164 phone number', () => {
    expect(
      whatsappContactCreateSchema.safeParse({ phone_e164: '+919812345678', full_name: '' }).success,
    ).toBe(false);
    expect(
      whatsappContactCreateSchema.safeParse({ phone_e164: '9812345678', full_name: 'Asha' })
        .success,
    ).toBe(false);
  });

  it('rejects an invalid email and more than 40 tags', () => {
    expect(
      whatsappContactCreateSchema.safeParse({
        phone_e164: '+919812345678',
        full_name: 'Asha',
        email: 'not-an-email',
      }).success,
    ).toBe(false);
    expect(
      whatsappContactCreateSchema.safeParse({
        phone_e164: '+919812345678',
        full_name: 'Asha',
        tags: Array.from({ length: 41 }, (_, index) => `tag-${index}`),
      }).success,
    ).toBe(false);
  });
});

describe('whatsapp template content contracts', () => {
  it('requires body placeholders to start at {{1}}', () => {
    expect(fieldPaths({ ...base, body: 'Hi {{0}}' })).toContain('body');
    expect(fieldPaths({ ...base, body: 'Hi {{0}} and {{1}}' })).toContain('body');
    expect(fieldPaths({ ...base, body: 'Hi {{1}} and {{2}}' })).toEqual([]);
  });

  it('rejects placeholders in the header and footer', () => {
    expect(fieldPaths({ ...base, header: { type: 'text', text: 'Hi {{1}}' } })).toContain(
      'header.text',
    );
    expect(fieldPaths({ ...base, footer: 'Reply {{1}}' })).toContain('footer');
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

  it('accepts inbox template send button values and defaults them to empty', () => {
    const templateId = '00000000-0000-4000-8000-000000000001';
    const withButton = whatsappConversationMessageSendSchema.safeParse({
      kind: 'template',
      template_id: templateId,
      variables: ['Asha'],
      button_variables: [{ button_index: 0, value: 'A123' }],
    });
    const withoutButton = whatsappConversationMessageSendSchema.safeParse({
      kind: 'template',
      template_id: templateId,
      variables: [],
    });

    expect(withButton.success).toBe(true);
    expect(withoutButton.success && withoutButton.data.button_variables).toEqual([]);
    expect(
      whatsappConversationMessageSendSchema.safeParse({
        kind: 'template',
        template_id: templateId,
        variables: [],
        button_variables: [{ button_index: 0, value: 'A 123' }],
      }).success,
    ).toBe(false);
    expect(
      whatsappConversationMessageSendSchema.safeParse({
        kind: 'template',
        template_id: templateId,
        variables: [],
        button_variables: [
          { button_index: 0, value: 'A123' },
          { button_index: 0, value: 'B456' },
        ],
      }).success,
    ).toBe(false);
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
    const projection = {
      campaign_id: '00000000-0000-4000-8000-000000000002',
      audience_id: '00000000-0000-4000-8000-000000000003',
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
    };

    expect(whatsappCampaignSchema.safeParse(projection).success).toBe(true);
    expect(
      whatsappCampaignDetailSchema.safeParse({
        ...projection,
        audience: { type: 'phones', phones: ['+919812345678'] },
        include_non_opt_in: true,
        webhook_events_received: true,
      }).success,
    ).toBe(true);
    expect(
      whatsappCampaignDetailSchema.safeParse({
        ...projection,
        audience: { type: 'phones', phones: ['+919812345678'] },
        include_non_opt_in: true,
      }).success,
    ).toBe(false);
  });

  it('parses inbox update events with a conversation scope', () => {
    const event = {
      type: 'inbox.updated',
      account_id: '00000000-0000-4000-8000-000000000003',
      conversation_id: '00000000-0000-4000-8000-000000000002',
      scope: 'inbox',
      occurred_at: '2026-12-13T04:30:02Z',
    };

    expect(whatsappInboxEventSchema.safeParse(event).success).toBe(true);
    expect(whatsappInboxEventSchema.safeParse({ ...event, scope: 'thread' }).success).toBe(true);
    expect(whatsappInboxEventSchema.safeParse({ ...event, scope: 'contact' }).success).toBe(false);
    expect(whatsappInboxEventSchema.safeParse({ ...event, type: 'message.updated' }).success).toBe(
      false,
    );
    expect(whatsappInboxEventSchema.safeParse({ ...event, conversation_id: 'not-a-uuid' }).success).toBe(
      false,
    );
  });
});
