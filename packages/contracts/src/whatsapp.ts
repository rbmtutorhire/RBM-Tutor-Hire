import { z } from 'zod';

import { paginationSchema } from './envelope.js';

export const whatsappPhoneSchema = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/, 'must be an E.164 phone number');

export const whatsappTagSchema = z.string().trim().min(1).max(40);

export function isValidWhatsappTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const whatsappAccountNameSchema = z.string().trim().min(1).max(80);

export const whatsappAccountTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidWhatsappTimezone, 'must be a valid IANA timezone');

export const whatsappAccountSchema = z.object({
  account_id: z.uuid(),
  name: z.string(),
  timezone: z.string(),
  is_default: z.boolean(),
  is_active: z.boolean(),
  webhook_path: z.string(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});

export type WhatsappAccount = z.infer<typeof whatsappAccountSchema>;

export const whatsappAccountListResponseSchema = z.object({
  accounts: z.array(whatsappAccountSchema),
});

export type WhatsappAccountListResponse = z.infer<typeof whatsappAccountListResponseSchema>;

export const whatsappAccountCreateSchema = z.object({
  name: whatsappAccountNameSchema,
  timezone: whatsappAccountTimezoneSchema.default('Asia/Kolkata'),
});

export type WhatsappAccountCreate = z.infer<typeof whatsappAccountCreateSchema>;

export const whatsappAccountUpdateSchema = z
  .object({
    name: whatsappAccountNameSchema.optional(),
    timezone: whatsappAccountTimezoneSchema.optional(),
    is_default: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: 'must include at least one field',
  });

export type WhatsappAccountUpdate = z.infer<typeof whatsappAccountUpdateSchema>;

export const whatsappAudienceNameSchema = z.string().trim().min(1).max(80);

export const whatsappAudienceSchema = z.object({
  audience_id: z.uuid(),
  name: z.string(),
  is_default: z.boolean(),
  is_active: z.boolean(),
  contacts_total: z.number().int().nonnegative(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});

export type WhatsappAudience = z.infer<typeof whatsappAudienceSchema>;

export const whatsappAudienceListResponseSchema = z.object({
  audiences: z.array(whatsappAudienceSchema),
});

export type WhatsappAudienceListResponse = z.infer<typeof whatsappAudienceListResponseSchema>;

export const whatsappAudienceCreateSchema = z.object({
  name: whatsappAudienceNameSchema,
});

export type WhatsappAudienceCreate = z.infer<typeof whatsappAudienceCreateSchema>;

export const whatsappAudienceUpdateSchema = z
  .object({
    name: whatsappAudienceNameSchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: 'must include at least one field',
  });

export type WhatsappAudienceUpdate = z.infer<typeof whatsappAudienceUpdateSchema>;

export const whatsappAudienceAssignSchema = z.object({
  audience_id: z.uuid(),
});

export type WhatsappAudienceAssign = z.infer<typeof whatsappAudienceAssignSchema>;

export const whatsappContactSchema = z.object({
  contact_id: z.uuid(),
  audience_id: z.uuid().nullable(),
  phone_e164: whatsappPhoneSchema,
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  city: z.string().nullable(),
  tags: z.array(z.string()).max(40),
  attributes: z.record(z.string(), z.string()),
  opt_in: z.boolean(),
  opt_in_source: z.enum(['csv', 'manual', 'inbound_reply']).nullable(),
  is_suppressed: z.boolean(),
  suppression_reason: z.string().nullable(),
  last_interaction_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
});

export type WhatsappContact = z.infer<typeof whatsappContactSchema>;

const repeatableString = z.preprocess(
  (value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]),
  z.array(z.string()).optional(),
);

export const whatsappContactListQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  tag: repeatableString,
  opt_in: z.enum(['true', 'false']).optional(),
  suppressed: z.enum(['true', 'false']).optional(),
  archived: z.enum(['true', 'false']).default('false'),
  sort: z
    .enum(['created_at', 'updated_at', 'full_name', 'last_interaction_at'])
    .default('created_at'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type WhatsappContactListQuery = z.infer<typeof whatsappContactListQuerySchema>;

export const whatsappContactListResponseSchema = z.object({
  items: z.array(whatsappContactSchema),
  pagination: paginationSchema,
});

export type WhatsappContactListResponse = z.infer<typeof whatsappContactListResponseSchema>;

export const whatsappTagColorSchema = z.enum([
  'neutral',
  'primary',
  'success',
  'warning',
  'danger',
  'info',
  'accent',
]);

export type WhatsappTagColor = z.infer<typeof whatsappTagColorSchema>;

export const whatsappTagDescriptionSchema = z.string().trim().min(1).max(120);

export const whatsappContactTagUsageSchema = z.object({
  tag: z.string(),
  contact_count: z.number().int().nonnegative(),
  archived_count: z.number().int().nonnegative(),
  color: whatsappTagColorSchema.nullable(),
  description: z.string().nullable(),
});

export type WhatsappContactTagUsage = z.infer<typeof whatsappContactTagUsageSchema>;

export const whatsappContactTagListResponseSchema = z.object({
  tags: z.array(whatsappContactTagUsageSchema),
});

export type WhatsappContactTagListResponse = z.infer<typeof whatsappContactTagListResponseSchema>;

export const whatsappTagCreateSchema = z.object({
  tag: whatsappTagSchema,
  color: whatsappTagColorSchema.nullable().optional(),
  description: whatsappTagDescriptionSchema.nullable().optional(),
});

export type WhatsappTagCreate = z.infer<typeof whatsappTagCreateSchema>;

export const whatsappTagUpdateSchema = z.object({
  action: z.literal('update'),
  tag: whatsappTagSchema,
  color: whatsappTagColorSchema.nullable().optional(),
  description: whatsappTagDescriptionSchema.nullable().optional(),
});

export const whatsappTagActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('rename'),
    tag: whatsappTagSchema,
    new_tag: whatsappTagSchema,
  }),
  z.object({
    action: z.literal('delete'),
    tag: whatsappTagSchema,
  }),
  whatsappTagUpdateSchema,
]);

export type WhatsappTagAction = z.infer<typeof whatsappTagActionSchema>;

export const whatsappTagActionResponseSchema = z.object({
  action: z.enum(['rename', 'delete', 'update']),
  tag: z.string(),
  new_tag: z.string().nullable(),
  contacts_updated: z.number().int().nonnegative(),
  color: whatsappTagColorSchema.nullable().optional(),
  description: z.string().nullable().optional(),
});

export type WhatsappTagActionResponse = z.infer<typeof whatsappTagActionResponseSchema>;

const whatsappContactIdsSchema = z.array(z.uuid()).min(1).max(200);

export const whatsappContactArchiveSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('selected'),
    contact_ids: whatsappContactIdsSchema,
    confirm_count: z.number().int().positive(),
  }),
  z.object({
    mode: z.literal('tag'),
    tag: whatsappTagSchema,
    confirm_tag: whatsappTagSchema,
  }),
]);

export type WhatsappContactArchive = z.infer<typeof whatsappContactArchiveSchema>;

export const whatsappContactArchiveResponseSchema = z.object({
  archived: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export type WhatsappContactArchiveResponse = z.infer<typeof whatsappContactArchiveResponseSchema>;

export const whatsappContactRestoreSchema = z.object({
  contact_ids: whatsappContactIdsSchema,
  tags: z.array(whatsappTagSchema).min(1).max(40),
});

export type WhatsappContactRestore = z.infer<typeof whatsappContactRestoreSchema>;

export const whatsappContactRestoreResponseSchema = z.object({
  restored: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export type WhatsappContactRestoreResponse = z.infer<typeof whatsappContactRestoreResponseSchema>;

export const whatsappContactBulkTagsSchema = z
  .object({
    contact_ids: z.array(z.uuid()).min(1).max(200),
    add_tags: z.array(whatsappTagSchema).max(40).optional(),
    remove_tags: z.array(whatsappTagSchema).max(40).optional(),
  })
  .superRefine((input, context) => {
    const hasAdd = (input.add_tags?.length ?? 0) > 0;
    const hasRemove = (input.remove_tags?.length ?? 0) > 0;

    if (!hasAdd && !hasRemove) {
      context.addIssue({
        code: 'custom',
        path: ['add_tags'],
        message: 'add or remove at least one tag',
      });
    }
  });

export type WhatsappContactBulkTags = z.infer<typeof whatsappContactBulkTagsSchema>;

export const whatsappContactBulkTagsResponseSchema = z.object({
  updated: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  added: z.array(z.string()).max(40),
  removed: z.array(z.string()).max(40),
});

export type WhatsappContactBulkTagsResponse = z.infer<typeof whatsappContactBulkTagsResponseSchema>;

export const whatsappContactUpdateSchema = z
  .object({
    audience_id: z.uuid().optional(),
    full_name: z.string().trim().max(100).nullable().optional(),
    email: z.string().trim().email().max(320).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    tags: z.array(whatsappTagSchema).max(40).optional(),
    attributes: z.record(z.string(), z.string()).optional(),
    opt_in: z.boolean().optional(),
    opt_in_source: z.enum(['csv', 'manual', 'inbound_reply']).nullable().optional(),
    is_suppressed: z.boolean().optional(),
    suppression_reason: z.enum(['opt_out', 'undeliverable', 'manual']).nullable().optional(),
  })
  .superRefine((input, context) => {
    if (input.is_suppressed === true && input.suppression_reason == null) {
      context.addIssue({
        code: 'custom',
        path: ['suppression_reason'],
        message: 'is required when suppressing a contact',
      });
    }
  });

export type WhatsappContactUpdate = z.infer<typeof whatsappContactUpdateSchema>;

export const whatsappContactCreateSchema = z.object({
  phone_e164: whatsappPhoneSchema,
  full_name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(320).optional(),
  tags: z.array(whatsappTagSchema).max(40).optional(),
  attributes: z.record(z.string(), z.string()).optional(),
  opt_in: z.boolean().default(false),
});

export type WhatsappContactCreate = z.infer<typeof whatsappContactCreateSchema>;

export const whatsappTemplateButtonTypeSchema = z.enum([
  'QUICK_REPLY',
  'URL',
  'PHONE_NUMBER',
  'COPY_CODE',
]);

export const whatsappTemplateButtonSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('QUICK_REPLY'),
    text: z.string(),
  }),
  z.object({
    type: z.literal('URL'),
    text: z.string(),
    url: z.string(),
    example: z.string().optional(),
  }),
  z.object({
    type: z.literal('PHONE_NUMBER'),
    text: z.string(),
    phone_number: z.string(),
  }),
  z.object({
    type: z.literal('COPY_CODE'),
    example: z.string(),
  }),
]);

export const whatsappTemplateHeaderSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
});

export const whatsappTemplateCategorySchema = z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']);

export const whatsappTemplateStatusSchema = z.enum([
  'draft',
  'pending',
  'approved',
  'rejected',
  'disabled',
]);

export const whatsappTemplateSchema = z.object({
  template_id: z.uuid(),
  audience_id: z.uuid().nullable(),
  name: z.string(),
  language: z.string(),
  category: whatsappTemplateCategorySchema,
  status: whatsappTemplateStatusSchema,
  version: z.number().int(),
  meta_template_id: z.string().nullable(),
  rejection_reason: z.string().nullable(),
  variables: z.number().int(),
  header: whatsappTemplateHeaderSchema.nullable(),
  body: z.string(),
  footer: z.string().nullable(),
  buttons: z.array(whatsappTemplateButtonSchema),
  has_media_header: z.boolean(),
  created_at: z.iso.datetime({ offset: true }),
  submitted_at: z.iso.datetime({ offset: true }).nullable(),
  approved_at: z.iso.datetime({ offset: true }).nullable(),
  last_synced_at: z.iso.datetime({ offset: true }).nullable(),
});

export type WhatsappTemplate = z.infer<typeof whatsappTemplateSchema>;

export const whatsappTemplateListQuerySchema = z.object({
  status: whatsappTemplateStatusSchema.optional(),
  category: whatsappTemplateCategorySchema.optional(),
  language: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).optional(),
  unassigned: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type WhatsappTemplateListQuery = z.infer<typeof whatsappTemplateListQuerySchema>;

export const whatsappTemplateListResponseSchema = z.object({
  items: z.array(whatsappTemplateSchema),
  pagination: paginationSchema,
});

export type WhatsappTemplateListResponse = z.infer<typeof whatsappTemplateListResponseSchema>;

export const whatsappTemplateLanguageSchema = z.enum(['en', 'en_US', 'hi']);

export const whatsappTemplateNameSchema = z
  .string()
  .regex(/^[a-z0-9_]{1,100}$/, 'must use lowercase letters, numbers and underscores (max 100)');

export const whatsappTemplateInputButtonSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('QUICK_REPLY'),
    text: z.string().trim().min(1).max(25),
  }),
  z.object({
    type: z.literal('URL'),
    text: z.string().trim().min(1).max(25),
    url: z.string().trim().min(1).max(2000),
    example: z.string().trim().min(1).max(2000).optional(),
  }),
  z.object({
    type: z.literal('PHONE_NUMBER'),
    text: z.string().trim().min(1).max(25),
    phone_number: z
      .string()
      .trim()
      .max(20)
      .regex(/^\+?[0-9]{8,20}$/, 'must be a phone number with 8-20 digits'),
  }),
  z.object({
    type: z.literal('COPY_CODE'),
    example: z.string().trim().min(1).max(20),
  }),
]);

export const whatsappTemplateInputHeaderSchema = z.object({
  type: z.literal('text'),
  text: z.string().trim().min(1).max(60),
});

function hasTemplateToken(value: string): boolean {
  return /\{\{|\}\}/.test(value);
}

type TemplateInputButton = z.infer<typeof whatsappTemplateInputButtonSchema>;

function templateContentIssues(
  input: {
    header?: { text: string } | null;
    body: string;
    footer?: string | null;
    buttons: TemplateInputButton[];
  },
  context: z.core.$RefinementCtx,
): void {
  if (input.header != null && hasTemplateToken(input.header.text)) {
    context.addIssue({
      code: 'custom',
      path: ['header', 'text'],
      message: 'must not contain placeholders',
    });
  }

  if (input.footer != null && hasTemplateToken(input.footer)) {
    context.addIssue({
      code: 'custom',
      path: ['footer'],
      message: 'must not contain placeholders',
    });
  }

  if (hasTemplateToken(input.body.replace(/\{\{[0-9]+\}\}/g, ''))) {
    context.addIssue({
      code: 'custom',
      path: ['body'],
      message: 'contains a malformed placeholder',
    });
  }

  const positions = Array.from(input.body.matchAll(/\{\{([0-9]+)\}\}/g)).map((match) =>
    Number(match[1]),
  );

  if (positions.some((position) => !Number.isInteger(position) || position < 1)) {
    context.addIssue({
      code: 'custom',
      path: ['body'],
      message: 'placeholders must start at {{1}}',
    });
  }

  const positivePositions = positions.filter(
    (position) => Number.isInteger(position) && position > 0,
  );

  if (positivePositions.length > 0) {
    const highest = Math.max(...positivePositions);

    for (let position = 1; position <= highest; position += 1) {
      if (!positivePositions.includes(position)) {
        context.addIssue({
          code: 'custom',
          path: ['body'],
          message: `placeholders must run contiguously from {{1}} to {{${highest}}}`,
        });
        break;
      }
    }
  }

  const counts = {
    url: input.buttons.filter((button) => button.type === 'URL').length,
    phone: input.buttons.filter((button) => button.type === 'PHONE_NUMBER').length,
    copy: input.buttons.filter((button) => button.type === 'COPY_CODE').length,
  };

  if (input.buttons.length > 10) {
    context.addIssue({
      code: 'custom',
      path: ['buttons'],
      message: 'may include at most 10 buttons',
    });
  }

  if (counts.url > 2) {
    context.addIssue({
      code: 'custom',
      path: ['buttons'],
      message: 'may include at most 2 URL buttons',
    });
  }

  if (counts.phone > 1) {
    context.addIssue({
      code: 'custom',
      path: ['buttons'],
      message: 'may include at most 1 phone number button',
    });
  }

  if (counts.copy > 1) {
    context.addIssue({
      code: 'custom',
      path: ['buttons'],
      message: 'may include at most 1 copy code button',
    });
  }

  let groups = 0;
  let lastGroup: 'quick' | 'action' | null = null;

  input.buttons.forEach((button, index) => {
    const group = button.type === 'QUICK_REPLY' ? 'quick' : 'action';

    if (group !== lastGroup) {
      groups += 1;
      lastGroup = group;

      if (groups > 2) {
        context.addIssue({
          code: 'custom',
          path: ['buttons', index, 'type'],
          message: 'quick replies and action buttons must be grouped together',
        });
      }
    }

    if (button.type !== 'URL') {
      return;
    }

    const url = button.url;
    const tokenCount = url.match(/\{\{1\}\}/g)?.length ?? 0;
    const hasToken = hasTemplateToken(url);

    if (!hasToken) {
      if (button.example !== undefined) {
        context.addIssue({
          code: 'custom',
          path: ['buttons', index, 'example'],
          message: 'is only allowed when the URL contains {{1}}',
        });
      }

      if (!/^https?:\/\/[^\s{}]+$/i.test(url)) {
        context.addIssue({
          code: 'custom',
          path: ['buttons', index, 'url'],
          message: 'must be a valid http:// or https:// URL',
        });
      }

      return;
    }

    const prefix = url.endsWith('{{1}}') ? url.slice(0, -6) : '';

    if (
      tokenCount !== 1 ||
      !url.endsWith('{{1}}') ||
      hasTemplateToken(prefix) ||
      !/^https?:\/\/[^\s{}]+$/i.test(prefix)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['buttons', index, 'url'],
        message: 'must be a valid URL with one {{1}} variable at the end',
      });
    }

    if (button.example === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['buttons', index, 'example'],
        message: 'is required when the URL contains {{1}}',
      });
    } else if (/\s/.test(button.example)) {
      context.addIssue({
        code: 'custom',
        path: ['buttons', index, 'example'],
        message: 'must not contain spaces',
      });
    }
  });
}

const templateContentShape = {
  header: whatsappTemplateInputHeaderSchema.nullable().optional(),
  body: z.string().trim().min(1).max(1024),
  footer: z.string().trim().min(1).max(60).nullable().optional(),
  buttons: z.array(whatsappTemplateInputButtonSchema).max(10).default([]),
};

export const whatsappTemplateCreateSchema = z
  .object({
    name: whatsappTemplateNameSchema,
    language: whatsappTemplateLanguageSchema,
    category: whatsappTemplateCategorySchema,
    ...templateContentShape,
    based_on_template_id: z.uuid().nullable().optional(),
  })
  .superRefine(templateContentIssues);

export type WhatsappTemplateCreate = z.infer<typeof whatsappTemplateCreateSchema>;

export const whatsappTemplateUpdateSchema = z
  .object(templateContentShape)
  .superRefine(templateContentIssues);

export type WhatsappTemplateUpdate = z.infer<typeof whatsappTemplateUpdateSchema>;

export const whatsappCampaignStatusSchema = z.enum([
  'draft',
  'scheduled',
  'running',
  'paused',
  'completed',
  'cancelled',
  'failed',
]);

export type WhatsappCampaignStatus = z.infer<typeof whatsappCampaignStatusSchema>;

export const whatsappCampaignAudienceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('all') }),
  z.object({
    type: z.literal('tag'),
    tag: whatsappTagSchema,
  }),
  z.object({
    type: z.literal('phones'),
    phones: z.array(whatsappPhoneSchema).min(1),
    tag: whatsappTagSchema.optional(),
  }),
  z.object({
    type: z.literal('filter'),
    opt_in: z.boolean().optional(),
    tags: z.array(whatsappTagSchema).max(40).optional(),
  }),
]);

export type WhatsappCampaignAudience = z.infer<typeof whatsappCampaignAudienceSchema>;

export const whatsappCampaignVariableSchema = z.discriminatedUnion('source', [
  z.object({
    position: z.number().int().positive(),
    source: z.literal('fixed'),
    value: z.string().trim().min(1).max(1024),
  }),
  z.object({
    position: z.number().int().positive(),
    source: z.literal('field'),
    field: z.string().trim().min(1),
  }),
]);

export type WhatsappCampaignVariable = z.infer<typeof whatsappCampaignVariableSchema>;

export const whatsappCampaignButtonVariableSchema = z.object({
  button_index: z.number().int().min(0).max(9),
  value: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine((value) => !/\s/.test(value), 'must not contain whitespace'),
});

export type WhatsappCampaignButtonVariable = z.infer<typeof whatsappCampaignButtonVariableSchema>;

export const whatsappCampaignCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    template_id: z.uuid(),
    audience: whatsappCampaignAudienceSchema,
    variables: z.array(whatsappCampaignVariableSchema).default([]),
    button_variables: z.array(whatsappCampaignButtonVariableSchema).max(2).default([]),
    include_non_opt_in: z.boolean().default(false),
    scheduled_at: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((input, context) => {
    const positions = input.variables.map((variable) => variable.position);

    if (new Set(positions).size !== positions.length) {
      context.addIssue({
        code: 'custom',
        path: ['variables'],
        message: 'must not repeat a body variable position',
      });
    }

    [...positions]
      .sort((left, right) => left - right)
      .forEach((position, index) => {
        if (position !== index + 1) {
          context.addIssue({
            code: 'custom',
            path: ['variables'],
            message: 'body variable positions must run contiguously from 1',
          });
        }
      });

    const buttonIndices = input.button_variables.map((variable) => variable.button_index);

    if (new Set(buttonIndices).size !== buttonIndices.length) {
      context.addIssue({
        code: 'custom',
        path: ['button_variables'],
        message: 'must not repeat a button index',
      });
    }
  });

export type WhatsappCampaignCreate = z.infer<typeof whatsappCampaignCreateSchema>;

export const whatsappCampaignPreviewSchema = z.object({
  template_id: z.uuid(),
  audience: whatsappCampaignAudienceSchema,
  include_non_opt_in: z.boolean().default(false),
});

export type WhatsappCampaignPreview = z.infer<typeof whatsappCampaignPreviewSchema>;

export const whatsappCampaignActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('start'),
    scheduled_at: z.iso.datetime({ offset: true }),
  }),
  z.object({
    action: z.literal('reschedule'),
    scheduled_at: z.iso.datetime({ offset: true }),
  }),
  z.object({ action: z.literal('unschedule') }),
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('resume') }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('retry_failed') }),
]);

export type WhatsappCampaignAction = z.infer<typeof whatsappCampaignActionSchema>;

export const whatsappCampaignAudiencePreviewSchema = z.object({
  total: z.number().int().nonnegative(),
  suppressed_excluded: z.number().int().nonnegative(),
  frequency_capped: z.number().int().nonnegative(),
  ignored_excluded: z.number().int().nonnegative(),
  non_opt_in: z.number().int().nonnegative(),
});

export type WhatsappCampaignAudiencePreview = z.infer<typeof whatsappCampaignAudiencePreviewSchema>;

export const whatsappCampaignTotalsSchema = z.object({
  queued: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
  delivered: z.number().int().nonnegative(),
  read: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  frequency_capped: z.number().int().nonnegative(),
  replied: z.number().int().nonnegative(),
});

export type WhatsappCampaignTotals = z.infer<typeof whatsappCampaignTotalsSchema>;

export const whatsappCampaignSchema = z.object({
  campaign_id: z.uuid(),
  audience_id: z.uuid(),
  name: z.string(),
  status: whatsappCampaignStatusSchema,
  template_id: z.uuid(),
  template_name: z.string(),
  language: z.string(),
  scheduled_at: z.iso.datetime({ offset: true }).nullable(),
  started_at: z.iso.datetime({ offset: true }).nullable(),
  completed_at: z.iso.datetime({ offset: true }).nullable(),
  paused_reason: z.enum(['usage_guard', 'quality_guard', 'operator']).nullable(),
  paused_at: z.iso.datetime({ offset: true }).nullable(),
  waiting_reason: z.enum(['quality_guard', 'usage_guard']).nullable(),
  retry_count: z.number().int().min(0).max(1),
  totals: whatsappCampaignTotalsSchema,
  audience_preview: whatsappCampaignAudiencePreviewSchema,
});

export type WhatsappCampaign = z.infer<typeof whatsappCampaignSchema>;

export const whatsappCampaignDetailSchema = whatsappCampaignSchema.extend({
  audience: whatsappCampaignAudienceSchema,
  include_non_opt_in: z.boolean(),
  webhook_events_received: z.boolean(),
});

export type WhatsappCampaignDetail = z.infer<typeof whatsappCampaignDetailSchema>;

export const whatsappCampaignPreviewResponseSchema = z.object({
  audience_preview: whatsappCampaignAudiencePreviewSchema,
});

export type WhatsappCampaignPreviewResponse = z.infer<typeof whatsappCampaignPreviewResponseSchema>;

export const whatsappCampaignListQuerySchema = z.object({
  status: whatsappCampaignStatusSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  created_from: z.iso.datetime({ offset: true }).optional(),
  created_to: z.iso.datetime({ offset: true }).optional(),
  scheduled_from: z.iso.datetime({ offset: true }).optional(),
  scheduled_to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type WhatsappCampaignListQuery = z.infer<typeof whatsappCampaignListQuerySchema>;

export const whatsappCampaignListResponseSchema = z.object({
  items: z.array(whatsappCampaignSchema),
  pagination: paginationSchema,
});

export type WhatsappCampaignListResponse = z.infer<typeof whatsappCampaignListResponseSchema>;

export const whatsappNumberHealthCheckSchema = z.object({
  quality_rating: z.string().nullable(),
  messaging_limit_tier: z.string().nullable(),
  throughput: z.number().int().nonnegative().nullable(),
  is_send_blocked: z.boolean(),
  blocked_reason: z.string().nullable(),
  checked_at: z.iso.datetime({ offset: true }),
});

export type WhatsappNumberHealthCheck = z.infer<typeof whatsappNumberHealthCheckSchema>;

export const whatsappNumberHealthSchema = z.object({
  quality_rating: z.string().nullable(),
  messaging_limit_tier: z.string().nullable(),
  throughput: z.number().int().nonnegative().nullable(),
  is_send_blocked: z.boolean(),
  blocked_reason: z.string().nullable(),
  checked_at: z.iso.datetime({ offset: true }).nullable(),
  health_stale: z.boolean(),
  checks: z.array(whatsappNumberHealthCheckSchema),
});

export type WhatsappNumberHealth = z.infer<typeof whatsappNumberHealthSchema>;

export const whatsappAudienceSummarySchema = z.object({
  audience_id: z.uuid(),
  name: z.string(),
  is_active: z.boolean(),
  contacts_total: z.number().int().nonnegative(),
  running_campaigns: z.number().int().nonnegative(),
  unread_total: z.number().int().nonnegative(),
});

export type WhatsappAudienceSummary = z.infer<typeof whatsappAudienceSummarySchema>;

export const whatsappSummarySchema = z.object({
  unread_total: z.number().int().nonnegative(),
  window_open_total: z.number().int().nonnegative(),
  running_campaigns: z.number().int().nonnegative(),
  contacts_total: z.number().int().nonnegative(),
  templates_approved: z.number().int().nonnegative(),
  templates_pending: z.number().int().nonnegative(),
  quality_rating: z.string().nullable(),
  messaging_limit_tier: z.string().nullable(),
  sends_today: z.number().int().nonnegative(),
  daily_cap: z.number().int().nonnegative(),
  usage_percent: z.number().int().nonnegative(),
  is_send_blocked: z.boolean(),
  stale: z.boolean(),
  health_stale: z.boolean(),
  audience_breakdown: z.array(whatsappAudienceSummarySchema),
});

export type WhatsappSummary = z.infer<typeof whatsappSummarySchema>;

export const whatsappImportMappingSchema = z
  .record(z.string().min(1), z.string().trim().min(1))
  .superRefine((mapping, context) => {
    if (mapping.phone === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'is required',
      });
    }

    const attributeKeys = Object.keys(mapping).filter(
      (key) => !['phone', 'full_name', 'email', 'city'].includes(key),
    );

    if (attributeKeys.length > 10) {
      context.addIssue({
        code: 'custom',
        path: ['mapping'],
        message: 'may include at most 10 attribute keys',
      });
    }
  });

export type WhatsappImportMapping = z.infer<typeof whatsappImportMappingSchema>;

export const whatsappImportTagsSchema = z.array(whatsappTagSchema).max(40);

export type WhatsappImportTags = z.infer<typeof whatsappImportTagsSchema>;

export const whatsappRecipientSchema = z.object({
  recipient_id: z.uuid(),
  contact_id: z.uuid().nullable(),
  phone_e164: whatsappPhoneSchema,
  status: z.string(),
  replied: z.boolean(),
  wamid: z.string().nullable(),
  error_code: z.string().nullable(),
  error_message: z.string().nullable(),
  sent_at: z.iso.datetime({ offset: true }).nullable(),
  status_at: z.iso.datetime({ offset: true }).nullable(),
});

export type WhatsappRecipient = z.infer<typeof whatsappRecipientSchema>;

export const whatsappRecipientStatusSchema = z.enum([
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled',
  'frequency_capped',
]);

export type WhatsappRecipientStatus = z.infer<typeof whatsappRecipientStatusSchema>;

export const whatsappRecipientListQuerySchema = z.object({
  status: whatsappRecipientStatusSchema.optional(),
  replied: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  format: z.enum(['json', 'csv']).default('json'),
});

export type WhatsappRecipientListQuery = z.infer<typeof whatsappRecipientListQuerySchema>;

export const whatsappRecipientListResponseSchema = z.object({
  items: z.array(whatsappRecipientSchema),
  pagination: paginationSchema,
});

export type WhatsappRecipientListResponse = z.infer<typeof whatsappRecipientListResponseSchema>;

export const whatsappConversationSchema = z.object({
  conversation_id: z.uuid(),
  contact_id: z.uuid(),
  phone_e164: whatsappPhoneSchema,
  full_name: z.string().nullable(),
  is_open: z.boolean(),
  unread_count: z.number().int().nonnegative(),
  window_expires_at: z.iso.datetime({ offset: true }).nullable(),
  last_inbound_at: z.iso.datetime({ offset: true }).nullable(),
  last_message_preview: z.string().nullable(),
  last_activity_at: z.iso.datetime({ offset: true }).nullable(),
  campaign_id: z.uuid().nullable(),
  is_suppressed: z.boolean(),
});

export type WhatsappConversation = z.infer<typeof whatsappConversationSchema>;

export const whatsappConversationFilterSchema = z.enum([
  'all',
  'open',
  'unread',
  'window_open',
  'window_closed',
]);

export type WhatsappConversationFilter = z.infer<typeof whatsappConversationFilterSchema>;

export const whatsappInboxScopeSchema = z.enum(['all', 'unassigned']);

export type WhatsappInboxScope = z.infer<typeof whatsappInboxScopeSchema>;

export const whatsappConversationListQuerySchema = z.object({
  filter: whatsappConversationFilterSchema.default('all'),
  q: z.string().trim().min(1).max(100).optional(),
  inbox_scope: whatsappInboxScopeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type WhatsappConversationListQuery = z.infer<typeof whatsappConversationListQuerySchema>;

export const whatsappConversationListResponseSchema = z.object({
  items: z.array(whatsappConversationSchema),
  pagination: paginationSchema,
  unread_total: z.number().int().nonnegative(),
  open_window_total: z.number().int().nonnegative(),
});

export type WhatsappConversationListResponse = z.infer<
  typeof whatsappConversationListResponseSchema
>;

export const whatsappInboxEventScopeSchema = z.enum(['inbox', 'thread']);

export type WhatsappInboxEventScope = z.infer<typeof whatsappInboxEventScopeSchema>;

export const whatsappInboxEventSchema = z.object({
  type: z.literal('inbox.updated'),
  account_id: z.uuid(),
  conversation_id: z.uuid(),
  scope: whatsappInboxEventScopeSchema,
  occurred_at: z.iso.datetime({ offset: true }),
});

export type WhatsappInboxEvent = z.infer<typeof whatsappInboxEventSchema>;

export const whatsappInboxMessageKindSchema = z.enum([
  'text',
  'image',
  'document',
  'audio',
  'video',
  'sticker',
  'location',
  'button_reply',
  'list_reply',
  'template',
  'unsupported',
]);

export type WhatsappInboxMessageKind = z.infer<typeof whatsappInboxMessageKindSchema>;

export const whatsappInboxMessageStatusSchema = z.enum(['sent', 'delivered', 'read', 'failed']);

export type WhatsappInboxMessageStatus = z.infer<typeof whatsappInboxMessageStatusSchema>;

export const whatsappInboxMediaSchema = z.object({
  media_id: z.string().nullable(),
  mime_type: z.string().nullable(),
  file_name: z.string().nullable(),
  local_url: z.string().nullable(),
  download_status: z.enum(['pending', 'stored', 'failed', 'expired']).nullable(),
});

export type WhatsappInboxMedia = z.infer<typeof whatsappInboxMediaSchema>;

export const whatsappMediaRetryResponseSchema = z.object({
  download_status: z.enum(['stored', 'failed', 'expired']),
});

export type WhatsappMediaRetryResponse = z.infer<typeof whatsappMediaRetryResponseSchema>;

export const whatsappInboxMessageSchema = z.object({
  message_id: z.uuid(),
  direction: z.enum(['inbound', 'outbound']),
  kind: whatsappInboxMessageKindSchema,
  body: z.string().nullable(),
  media: whatsappInboxMediaSchema.nullable(),
  buttons: z.array(whatsappTemplateButtonSchema),
  wamid: z.string().nullable(),
  status: whatsappInboxMessageStatusSchema.nullable(),
  error_code: z.string().nullable(),
  error_message: z.string().nullable(),
  sent_by: z.string().nullable(),
  sent_at: z.iso.datetime({ offset: true }),
  created_at: z.iso.datetime({ offset: true }),
});

export type WhatsappInboxMessage = z.infer<typeof whatsappInboxMessageSchema>;

export const whatsappInboxNoteSchema = z.object({
  note_id: z.uuid(),
  body: z.string(),
  author: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type WhatsappInboxNote = z.infer<typeof whatsappInboxNoteSchema>;

export const whatsappConversationThreadQuerySchema = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
});

export type WhatsappConversationThreadQuery = z.infer<typeof whatsappConversationThreadQuerySchema>;

export const whatsappConversationThreadResponseSchema = z.object({
  conversation: whatsappConversationSchema,
  window: z.object({
    is_open: z.boolean(),
    expires_at: z.iso.datetime({ offset: true }).nullable(),
  }),
  messages: z.array(whatsappInboxMessageSchema),
  notes: z.array(whatsappInboxNoteSchema),
  has_more: z.boolean(),
});

export type WhatsappConversationThreadResponse = z.infer<
  typeof whatsappConversationThreadResponseSchema
>;

export const whatsappConversationStateUpdateSchema = z.object({
  is_open: z.boolean(),
});

export type WhatsappConversationStateUpdate = z.infer<typeof whatsappConversationStateUpdateSchema>;

export const whatsappConversationMessageSendSchema = z
  .discriminatedUnion('kind', [
    z.object({
      kind: z.literal('text'),
      body: z.string().trim().min(1).max(4_096),
    }),
    z.object({
      kind: z.literal('template'),
      template_id: z.uuid(),
      variables: z.array(z.string().trim().min(1)),
      button_variables: z.array(whatsappCampaignButtonVariableSchema).max(2).default([]),
    }),
  ])
  .superRefine((input, context) => {
    if (input.kind !== 'template') {
      return;
    }

    const buttonIndices = input.button_variables.map((variable) => variable.button_index);

    if (new Set(buttonIndices).size !== buttonIndices.length) {
      context.addIssue({
        code: 'custom',
        path: ['button_variables'],
        message: 'must not repeat a button index',
      });
    }
  });

export type WhatsappConversationMessageSend = z.infer<typeof whatsappConversationMessageSendSchema>;

export const whatsappConversationNoteCreateSchema = z.object({
  body: z.string().trim().min(1).max(1_000),
});

export type WhatsappConversationNoteCreate = z.infer<typeof whatsappConversationNoteCreateSchema>;

export const whatsappConversationNoteCreateResponseSchema = z.object({
  note_id: z.uuid(),
  created_at: z.iso.datetime({ offset: true }),
});

export type WhatsappConversationNoteCreateResponse = z.infer<
  typeof whatsappConversationNoteCreateResponseSchema
>;

export const whatsappConversationMessageSendResponseSchema = z.object({
  message_id: z.uuid(),
  wamid: z.string(),
  status: z.literal('sent'),
  window_expires_at: z.iso.datetime({ offset: true }).nullable(),
});

export type WhatsappConversationMessageSendResponse = z.infer<
  typeof whatsappConversationMessageSendResponseSchema
>;

export const whatsappContactDetailSchema = whatsappContactSchema.extend({
  recent_thread: whatsappConversationSchema.nullable(),
  campaign_history: z.array(whatsappRecipientSchema),
});

export type WhatsappContactDetail = z.infer<typeof whatsappContactDetailSchema>;

export const whatsappImportRejectedReasonSchema = z.enum([
  'PHONE_NOT_NORMALISABLE',
  'MISSING_NAME',
  'MALFORMED_ROW',
  'DUPLICATE_IN_FILE',
  'DUPLICATE_EXISTING',
]);

export const whatsappImportRejectedRowSchema = z.object({
  row: z.number().int().positive(),
  phone: z.string().nullable(),
  reason: whatsappImportRejectedReasonSchema,
});

export type WhatsappImportRejectedRow = z.infer<typeof whatsappImportRejectedRowSchema>;

export const whatsappImportPreviewResponseSchema = z.object({
  headers: z.array(z.string()),
  rows_total: z.number().int().nonnegative(),
  importable: z.number().int().nonnegative(),
  duplicates_in_file: z.number().int().nonnegative(),
  duplicates_existing: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  no_opt_in: z.number().int().nonnegative(),
  missing_name: z.number().int().nonnegative(),
  sample: z.array(
    z.object({
      phone_e164: whatsappPhoneSchema,
      full_name: z.string(),
    }),
  ),
  rejected: z.array(whatsappImportRejectedRowSchema),
});

export type WhatsappImportPreviewResponse = z.infer<typeof whatsappImportPreviewResponseSchema>;

export const whatsappImportCommitResponseSchema = z.object({
  import_id: z.uuid(),
  imported: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  tags: z.array(z.string()).max(40),
  rejected: z.array(whatsappImportRejectedRowSchema),
});

export type WhatsappImportCommitResponse = z.infer<typeof whatsappImportCommitResponseSchema>;

export const whatsappImportStatusSchema = z.enum(['running', 'completed', 'partial', 'failed']);

export const whatsappImportSummarySchema = z.object({
  import_id: z.uuid(),
  file_name: z.string(),
  rows_total: z.number().int().nonnegative(),
  imported: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
  tags: z.array(z.string()).max(40),
  status: whatsappImportStatusSchema,
  created_at: z.iso.datetime({ offset: true }),
});

export type WhatsappImportSummary = z.infer<typeof whatsappImportSummarySchema>;

export const whatsappImportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type WhatsappImportListQuery = z.infer<typeof whatsappImportListQuerySchema>;

export const whatsappImportListResponseSchema = z.object({
  items: z.array(whatsappImportSummarySchema),
  pagination: paginationSchema,
});

export type WhatsappImportListResponse = z.infer<typeof whatsappImportListResponseSchema>;

export const whatsappSettingSourceSchema = z.enum(['settings', 'env', 'default']);

export type WhatsappSettingSource = z.infer<typeof whatsappSettingSourceSchema>;

export const whatsappCredentialSchema = z.object({
  configured: z.boolean(),
  masked: z.string().nullable(),
});

export type WhatsappCredential = z.infer<typeof whatsappCredentialSchema>;

export const whatsappSettingsSchema = z.object({
  promotional_words: z.array(z.string()),
  short_link_domains: z.array(z.string()),
  optout_words: z.array(z.string()),
  optin_words: z.array(z.string()),
  optout_template_id: z.uuid().nullable(),
  optin_template_id: z.uuid().nullable(),
  send_rate_per_second: z.number().int(),
  send_burst: z.number().int(),
  drip_interval_ms: z.number().int(),
  window_hours: z.number().int(),
  same_number_min_gap_seconds: z.number().int(),
  marketing_cap_hours: z.number().int(),
  warmup_day1_cap: z.number().int(),
  warmup_day2_cap: z.number().int(),
  warmup_mid_cap: z.number().int(),
  warmup_started_at: z.iso.datetime({ offset: true }).nullable(),
  whatsapp_phone_number_id: z.string().nullable(),
  whatsapp_waba_id: z.string().nullable(),
  whatsapp_access_token: whatsappCredentialSchema,
  whatsapp_app_secret: whatsappCredentialSchema,
  whatsapp_verify_token: whatsappCredentialSchema,
  meta_graph_version: z.string(),
  sources: z.record(z.string(), whatsappSettingSourceSchema),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
});

export type WhatsappSettings = z.infer<typeof whatsappSettingsSchema>;

const nullableNumber = (minimum: number, maximum: number) =>
  z.number().int().min(minimum).max(maximum).nullable().optional();

export const whatsappSettingsUpdateSchema = z.object({
  promotional_words: z.array(z.string().trim().min(1).max(100)).optional(),
  short_link_domains: z.array(z.string().trim().min(1).max(255)).optional(),
  optout_words: z.array(z.string().trim().min(1).max(100)).min(1).optional(),
  optin_words: z.array(z.string().trim().min(1).max(100)).min(1).optional(),
  optout_template_id: z.uuid().nullable().optional(),
  optin_template_id: z.uuid().nullable().optional(),
  send_rate_per_second: nullableNumber(1, 80),
  send_burst: nullableNumber(1, 80),
  drip_interval_ms: nullableNumber(1000, 30_000),
  window_hours: nullableNumber(1, 168),
  same_number_min_gap_seconds: nullableNumber(1, 300),
  marketing_cap_hours: nullableNumber(1, 168),
  warmup_day1_cap: nullableNumber(1, 100_000),
  warmup_day2_cap: nullableNumber(1, 100_000),
  warmup_mid_cap: nullableNumber(1, 100_000),
  warmup_started_at: z.iso.datetime({ offset: true }).nullable().optional(),
  whatsapp_phone_number_id: z.string().trim().max(100).nullable().optional(),
  whatsapp_waba_id: z.string().trim().max(100).nullable().optional(),
  whatsapp_access_token: z.string().nullable().optional(),
  whatsapp_app_secret: z.string().nullable().optional(),
  whatsapp_verify_token: z.string().nullable().optional(),
  meta_graph_version: z
    .string()
    .regex(/^v[0-9]+\.[0-9]+$/, 'must look like v21.0')
    .nullable()
    .optional(),
});

export type WhatsappSettingsUpdate = z.infer<typeof whatsappSettingsUpdateSchema>;

export type WhatsappContactField = 'phone' | 'full_name' | 'email' | 'city';

export const WHATSAPP_CONTACT_FIELDS: readonly WhatsappContactField[] = [
  'phone',
  'full_name',
  'email',
  'city',
];
