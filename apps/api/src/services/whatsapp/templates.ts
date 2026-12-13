import type {
  WhatsappTemplate,
  WhatsappTemplateCreate,
  WhatsappTemplateListQuery,
  WhatsappTemplateListResponse,
  WhatsappTemplateUpdate,
} from '@rbm/contracts';
import { whatsappTemplateButtonSchema, whatsappTemplateUpdateSchema } from '@rbm/contracts';
import type { Logger } from 'pino';

import { Prisma } from '../../generated/prisma/client.js';
import { ApiError } from '../../lib/errors.js';
import type { Db } from '../../lib/db.js';
import { getResolvedWhatsappSettings } from './settings.js';
import {
  GraphRequestError,
  listTemplates,
  submitTemplate,
  type GraphCredentials,
  type GraphTemplateStatus,
} from './graph.js';

type TemplateRow = Awaited<ReturnType<Db['wa_templates']['findMany']>>[number];
type TemplateStatus = WhatsappTemplate['status'];
type CampaignTemplateStatus = 'draft' | 'scheduled' | 'running' | 'paused';

function header(row: TemplateRow): WhatsappTemplate['header'] {
  if (
    typeof row.header !== 'object' ||
    row.header === null ||
    !('type' in row.header) ||
    !('text' in row.header) ||
    row.header.type !== 'text' ||
    typeof row.header.text !== 'string'
  ) {
    return null;
  }

  return { type: 'text', text: row.header.text };
}

function buttons(row: TemplateRow): WhatsappTemplate['buttons'] {
  if (!Array.isArray(row.buttons)) {
    return [];
  }

  return row.buttons.flatMap((button) => {
    const parsed = whatsappTemplateButtonSchema.safeParse(button);

    return parsed.success ? [parsed.data] : [];
  });
}

export function toWhatsappTemplate(row: TemplateRow): WhatsappTemplate {
  return {
    template_id: row.id,
    name: row.name,
    language: row.language,
    category: row.category as WhatsappTemplate['category'],
    status: row.status as WhatsappTemplate['status'],
    version: row.version,
    meta_template_id: row.meta_template_id,
    rejection_reason: row.rejection_reason,
    variables: row.variable_count,
    header: header(row),
    body: row.body,
    footer: row.footer,
    buttons: buttons(row),
    created_at: row.created_at.toISOString(),
    submitted_at: row.submitted_at?.toISOString() ?? null,
    approved_at: row.approved_at?.toISOString() ?? null,
  };
}

export async function getWhatsappTemplate(db: Db, templateId: string): Promise<WhatsappTemplate> {
  const row = await db.wa_templates.findUnique({ where: { id: templateId } });

  if (row === null) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  return toWhatsappTemplate(row);
}

export async function listWhatsappTemplates(
  db: Db,
  query: WhatsappTemplateListQuery,
): Promise<WhatsappTemplateListResponse> {
  const where = {
    ...(query.status !== undefined ? { status: query.status } : {}),
    ...(query.category !== undefined ? { category: query.category } : {}),
    ...(query.language !== undefined ? { language: query.language } : {}),
    ...(query.q !== undefined
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' as const } },
            { body: { contains: query.q, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.wa_templates.count({ where }),
    db.wa_templates.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(toWhatsappTemplate),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

function variableCount(body: string): number {
  const positions = Array.from(body.matchAll(/\{\{([0-9]+)\}\}/g)).map((match) => Number(match[1]));

  return positions.length === 0 ? 0 : Math.max(...positions);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function nameTaken(): ApiError {
  return new ApiError(
    'TEMPLATE_NAME_TAKEN',
    'A pending or approved template with this name and language already exists.',
  );
}

function collectValidationIssues(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): ApiError {
  return ApiError.validation(
    error.issues.map((issue) => ({
      field: issue.path.length === 0 ? 'body' : issue.path.map(String).join('.'),
      issue: issue.message,
    })),
  );
}

function storedContent(row: TemplateRow): WhatsappTemplateUpdate {
  const projection = toWhatsappTemplate(row);
  const parsed = whatsappTemplateUpdateSchema.safeParse({
    header: projection.header,
    body: projection.body,
    footer: projection.footer,
    buttons: projection.buttons,
  });

  if (!parsed.success) {
    throw collectValidationIssues(parsed.error);
  }

  return parsed.data;
}

function componentPayload(content: WhatsappTemplateUpdate): Array<Record<string, unknown>> {
  const components: Array<Record<string, unknown>> = [];

  if (content.header != null) {
    components.push({ type: 'HEADER', format: 'TEXT', text: content.header.text });
  }

  components.push({ type: 'BODY', text: content.body });

  if (content.footer != null && content.footer.length > 0) {
    components.push({ type: 'FOOTER', text: content.footer });
  }

  if (content.buttons.length > 0) {
    components.push({
      type: 'BUTTONS',
      buttons: content.buttons.map((button) => {
        switch (button.type) {
          case 'URL':
            return {
              type: 'URL',
              text: button.text,
              url: button.url,
              ...(button.example === undefined ? {} : { example: [button.example] }),
            };
          case 'PHONE_NUMBER':
            return {
              type: 'PHONE_NUMBER',
              text: button.text,
              phone_number: button.phone_number,
            };
          case 'COPY_CODE':
            return { type: 'COPY_CODE', example: button.example };
          default:
            return { type: 'QUICK_REPLY', text: button.text };
        }
      }),
    });
  }

  return components;
}

function graphCredentials(settings: Awaited<ReturnType<typeof getResolvedWhatsappSettings>>): {
  credentials: GraphCredentials;
  wabaId: string;
} {
  if (settings.whatsapp_waba_id === null || settings.whatsapp_access_token === null) {
    throw new ApiError(
      'WHATSAPP_NOT_CONFIGURED',
      'Add the WhatsApp WABA ID and access token in Settings before submitting templates.',
    );
  }

  return {
    credentials: {
      version: settings.meta_graph_version,
      accessToken: settings.whatsapp_access_token,
    },
    wabaId: settings.whatsapp_waba_id,
  };
}

function metaFailure(error: unknown): ApiError {
  if (error instanceof GraphRequestError) {
    const code = error.code === null ? '' : ` (code ${error.code})`;

    return new ApiError(
      'META_TEMPLATE_SUBMIT_FAILED',
      `Meta could not accept this template${code}: ${error.message}`,
    );
  }

  return new ApiError(
    'META_TEMPLATE_SUBMIT_FAILED',
    'Meta could not accept this template. Try again later.',
  );
}

function syncFailure(error: unknown): ApiError {
  if (error instanceof GraphRequestError) {
    return new ApiError('META_SYNC_FAILED', `Meta status could not be read: ${error.message}`);
  }

  return new ApiError('META_SYNC_FAILED', 'Meta status could not be read. Try again later.');
}

function localStatus(status: string): TemplateStatus | null {
  switch (status.toUpperCase()) {
    case 'APPROVED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    case 'PENDING':
    case 'IN_APPEAL':
      return 'pending';
    case 'PAUSED':
    case 'DISABLED':
      return 'disabled';
    default:
      return null;
  }
}

function campaignInUseMessage(names: string[]): string {
  const list = names.join(', ');

  return names.length === 1
    ? `This template is still used by the campaign "${list}".`
    : `This template is still used by these campaigns: ${list}.`;
}

export async function createWhatsappTemplate(
  db: Db,
  input: WhatsappTemplateCreate,
): Promise<WhatsappTemplate> {
  let version = 1;

  if (input.based_on_template_id != null) {
    const source = await db.wa_templates.findUnique({
      where: { id: input.based_on_template_id },
    });

    if (source === null) {
      throw ApiError.validation([
        {
          field: 'based_on_template_id',
          issue: 'must reference an existing template',
        },
      ]);
    }

    if (source.status !== 'approved' && source.status !== 'rejected') {
      throw ApiError.validation([
        {
          field: 'based_on_template_id',
          issue: 'must reference an approved or rejected template',
        },
      ]);
    }

    if (source.name !== input.name || source.language !== input.language) {
      throw ApiError.validation([
        {
          field: 'based_on_template_id',
          issue: 'must use the same name and language as the source template',
        },
      ]);
    }

    version = source.version + 1;
  } else {
    const live = await db.wa_templates.findFirst({
      where: {
        name: input.name,
        language: input.language,
        status: { in: ['pending', 'approved'] },
      },
      select: { id: true },
    });

    if (live !== null) {
      throw nameTaken();
    }
  }

  try {
    const row = await db.wa_templates.create({
      data: {
        name: input.name,
        language: input.language,
        category: input.category,
        status: 'draft',
        version,
        header: input.header ?? Prisma.DbNull,
        body: input.body,
        footer: input.footer ?? null,
        buttons: input.buttons,
        variable_count: variableCount(input.body),
      },
    });

    return toWhatsappTemplate(row);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw nameTaken();
    }

    throw error;
  }
}

export async function updateWhatsappTemplate(
  db: Db,
  templateId: string,
  input: WhatsappTemplateUpdate,
): Promise<WhatsappTemplate> {
  const existing = await db.wa_templates.findUnique({ where: { id: templateId } });

  if (existing === null) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  if (existing.status !== 'draft') {
    throw new ApiError(
      'TEMPLATE_NOT_DRAFT',
      'Only a draft template can be edited. Create a new version instead.',
    );
  }

  const row = await db.wa_templates.update({
    where: { id: templateId },
    data: {
      header: input.header ?? Prisma.DbNull,
      body: input.body,
      footer: input.footer ?? null,
      buttons: input.buttons,
      variable_count: variableCount(input.body),
      updated_at: new Date(),
    },
  });

  return toWhatsappTemplate(row);
}

export async function submitWhatsappTemplate(
  db: Db,
  templateId: string,
): Promise<WhatsappTemplate> {
  const existing = await db.wa_templates.findUnique({ where: { id: templateId } });

  if (existing === null) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  if (existing.status !== 'draft') {
    throw new ApiError('TEMPLATE_NOT_DRAFT', 'Only a draft template can be submitted.');
  }

  const content = storedContent(existing);
  const settings = await getResolvedWhatsappSettings(db);
  const { credentials, wabaId } = graphCredentials(settings);

  const previous = await db.wa_templates.findFirst({
    where: {
      name: existing.name,
      language: existing.language,
      status: 'approved',
      id: { not: existing.id },
    },
  });

  if (previous !== null) {
    const campaigns = await db.wa_campaigns.findMany({
      where: {
        template_id: previous.id,
        status: {
          in: ['draft', 'scheduled', 'running', 'paused'] satisfies CampaignTemplateStatus[],
        },
      },
      select: { name: true },
      orderBy: { created_at: 'asc' },
      take: 10,
    });

    if (campaigns.length > 0) {
      throw new ApiError('TEMPLATE_IN_USE', campaignInUseMessage(campaigns.map((row) => row.name)));
    }
  }

  let submitted;

  try {
    submitted = await submitTemplate(credentials, wabaId, {
      name: existing.name,
      language: existing.language,
      category: existing.category,
      components: componentPayload(content),
    });
  } catch (error) {
    throw metaFailure(error);
  }

  if (typeof submitted.id !== 'string' || submitted.id.length === 0) {
    throw new ApiError(
      'META_TEMPLATE_SUBMIT_FAILED',
      'Meta did not return a template id. Try again later.',
    );
  }

  const now = new Date();
  const row = await db.$transaction(async (transaction) => {
    if (previous !== null) {
      await transaction.wa_templates.update({
        where: { id: previous.id },
        data: { status: 'disabled', updated_at: now },
      });
    }

    return transaction.wa_templates.update({
      where: { id: existing.id },
      data: {
        status: 'pending',
        meta_template_id: submitted.id,
        submitted_at: now,
        rejection_reason: null,
        updated_at: now,
      },
    });
  });

  return toWhatsappTemplate(row);
}

function matchingMetaTemplate(
  rows: GraphTemplateStatus[],
  existing: TemplateRow,
): GraphTemplateStatus | null {
  const byId =
    existing.meta_template_id === null
      ? undefined
      : rows.find((row) => row.id === existing.meta_template_id);

  return (
    byId ??
    rows.find((row) => row.name === existing.name && row.language === existing.language) ??
    null
  );
}

export async function syncWhatsappTemplate(
  db: Db,
  templateId: string,
  logger?: Pick<Logger, 'warn'>,
): Promise<WhatsappTemplate> {
  const existing = await db.wa_templates.findUnique({ where: { id: templateId } });

  if (existing === null) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  if (existing.meta_template_id === null) {
    throw new ApiError('META_SYNC_FAILED', 'This template has not been submitted to Meta.');
  }

  const settings = await getResolvedWhatsappSettings(db);
  const { credentials, wabaId } = graphCredentials(settings);
  const now = new Date();

  let rows: GraphTemplateStatus[];

  try {
    rows = await listTemplates(credentials, wabaId, existing.name);
  } catch (error) {
    throw syncFailure(error);
  }

  const match = matchingMetaTemplate(rows, existing);

  if (match === null) {
    if (existing.status === 'approved') {
      const row = await db.wa_templates.update({
        where: { id: existing.id },
        data: {
          status: 'disabled',
          last_synced_at: now,
          updated_at: now,
        },
      });

      return toWhatsappTemplate(row);
    }

    throw new ApiError('META_SYNC_FAILED', 'Meta did not return this template.');
  }

  const status = localStatus(match.status);

  if (status === null) {
    logger?.warn(
      {
        template_id: existing.id,
        meta_template_id: match.id,
        meta_status: match.status,
      },
      'Meta returned an unsupported template status; keeping the local status',
    );

    const row = await db.wa_templates.update({
      where: { id: existing.id },
      data: { last_synced_at: now, updated_at: now },
    });

    return toWhatsappTemplate(row);
  }

  const rejectionReason =
    status === 'rejected'
      ? match.rejected_reason?.trim() || 'Meta rejected this template without a reason.'
      : null;

  const row = await db.wa_templates.update({
    where: { id: existing.id },
    data: {
      status,
      meta_template_id: match.id,
      rejection_reason: rejectionReason,
      approved_at: status === 'approved' ? (existing.approved_at ?? now) : existing.approved_at,
      last_synced_at: now,
      updated_at: now,
    },
  });

  return toWhatsappTemplate(row);
}
