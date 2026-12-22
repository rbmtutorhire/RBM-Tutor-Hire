import {
  whatsappInboxMessageKindSchema,
  whatsappInboxMessageStatusSchema,
  whatsappTemplateButtonSchema,
  type WhatsappConversation,
  type WhatsappConversationListQuery,
  type WhatsappConversationListResponse,
  type WhatsappConversationMessageSend,
  type WhatsappConversationMessageSendResponse,
  type WhatsappConversationNoteCreate,
  type WhatsappConversationNoteCreateResponse,
  type WhatsappConversationStateUpdate,
  type WhatsappConversationThreadResponse,
  type WhatsappInboxMessage,
  type WhatsappInboxMedia,
  type WhatsappMediaRetryResponse,
  type WhatsappTemplate,
} from '@rbm/contracts';

import type { Prisma } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { presignObjectPreview, putObject } from '../../lib/storage.js';
import {
  buildTemplateComponents,
  renderTemplateBody,
  resolveTemplateButtons,
  whatsappSenderFor,
} from './broadcast.js';
import {
  GraphRequestError,
  type GraphMediaDownload,
  type GraphSendResult,
  type WhatsappSender,
} from './graph.js';
import { getWhatsappAudienceId } from './audience-context.js';
import { publishWhatsappInboxEvent } from './events.js';
import {
  fetchInboundMedia,
  inboundMediaStorageKey,
} from './media.js';
import { getWhatsappAccountId } from './account-context.js';
import { getResolvedWhatsappSettings } from './settings.js';

type ConversationContact = {
  full_name: string | null;
  is_suppressed: boolean;
};

type ConversationRow = {
  id: string;
  contact_id: string;
  phone_e164: string;
  is_open: boolean;
  unread_count: number;
  last_inbound_at: Date | null;
  last_message_at: Date | null;
  last_message_preview: string | null;
  first_campaign_id: string | null;
  contact: ConversationContact;
};

type MessageRow = {
  id: string;
  direction: string;
  kind: string;
  body: string | null;
  media_id: string | null;
  mime_type: string | null;
  file_name: string | null;
  storage_key: string | null;
  download_status: string | null;
  wamid: string | null;
  status: string | null;
  error_code: string | null;
  error_message: string | null;
  sent_by: string | null;
  sent_at: Date;
  created_at: Date;
  buttons: unknown;
  template: { buttons: unknown } | null;
};

type NoteRow = {
  id: string;
  body: string | null;
  sent_by: string | null;
  created_at: Date;
};

const messagesPerPage = 50;
const notesPerPage = 50;

function windowExpiry(lastInboundAt: Date | null, windowHours: number): Date | null {
  if (lastInboundAt === null) {
    return null;
  }

  return new Date(lastInboundAt.getTime() + windowHours * 3_600_000);
}

export function toWhatsappConversation(
  row: ConversationRow,
  windowHours: number,
): WhatsappConversation {
  return {
    conversation_id: row.id,
    contact_id: row.contact_id,
    phone_e164: row.phone_e164,
    full_name: row.contact.full_name,
    is_open: row.is_open,
    unread_count: row.unread_count,
    window_expires_at: windowExpiry(row.last_inbound_at, windowHours)?.toISOString() ?? null,
    last_inbound_at: row.last_inbound_at?.toISOString() ?? null,
    last_message_preview: row.last_message_preview,
    last_activity_at: row.last_message_at?.toISOString() ?? null,
    campaign_id: row.first_campaign_id,
    is_suppressed: row.contact.is_suppressed,
  };
}

function toInboxMedia(row: MessageRow, localUrl: string | null): WhatsappInboxMedia | null {
  if (
    row.media_id === null &&
    row.mime_type === null &&
    row.file_name === null &&
    row.download_status === null
  ) {
    return null;
  }

  const downloadStatus = row.download_status;
  const parsedDownloadStatus =
    downloadStatus === 'pending' ||
    downloadStatus === 'stored' ||
    downloadStatus === 'failed' ||
    downloadStatus === 'expired'
      ? downloadStatus
      : null;

  return {
    media_id: row.media_id,
    mime_type: row.mime_type,
    file_name: row.file_name,
    local_url: localUrl,
    download_status: parsedDownloadStatus,
  };
}

function toInboxMessage(row: MessageRow, localUrl: string | null): WhatsappInboxMessage {
  const kind = whatsappInboxMessageKindSchema.safeParse(row.kind);
  const status = whatsappInboxMessageStatusSchema.safeParse(row.status);
  const storedButtons = whatsappTemplateButtonSchema.array().safeParse(row.buttons);
  const fallbackButtons =
    row.kind === 'template' && row.template !== null
      ? whatsappTemplateButtonSchema.array().safeParse(row.template.buttons)
      : null;
  const buttons =
    row.kind === 'template'
      ? storedButtons.success && storedButtons.data.length > 0
        ? storedButtons.data
        : fallbackButtons?.success
          ? fallbackButtons.data
          : []
      : [];

  return {
    message_id: row.id,
    direction: row.direction === 'outbound' ? 'outbound' : 'inbound',
    kind: kind.success ? kind.data : 'unsupported',
    body: row.body,
    media: toInboxMedia(row, localUrl),
    buttons,
    wamid: row.wamid,
    status: status.success ? status.data : null,
    error_code: row.error_code,
    error_message: row.error_message,
    sent_by: row.sent_by,
    sent_at: row.sent_at.toISOString(),
    created_at: row.created_at.toISOString(),
  };
}

function toInboxNote(row: NoteRow): NoteRow & { note_id: string } {
  return {
    ...row,
    note_id: row.id,
  };
}

function inboxAudienceWhere(
  query: Pick<WhatsappConversationListQuery, 'inbox_scope'>,
): Prisma.wa_conversationsWhereInput {
  if (query.inbox_scope === 'all') {
    return {};
  }

  if (query.inbox_scope === 'unassigned') {
    return { contact: { is: { audience_id: null } } };
  }

  return { contact: { is: { audience_id: getWhatsappAudienceId() } } };
}

function conversationWhere(query: WhatsappConversationListQuery, windowStart: Date) {
  const clauses: Prisma.wa_conversationsWhereInput[] = [
    { account_id: getWhatsappAccountId() },
    inboxAudienceWhere(query),
  ];

  if (query.q !== undefined) {
    clauses.push({
      OR: [
        { phone_e164: { contains: query.q } },
        {
          contact: {
            is: {
              full_name: { contains: query.q, mode: 'insensitive' as const },
            },
          },
        },
      ],
    });
  }

  if (query.filter === 'open') {
    clauses.push({ is_open: true });
  } else if (query.filter === 'unread') {
    clauses.push({ unread_count: { gt: 0 } });
  } else if (query.filter === 'window_open') {
    clauses.push({ last_inbound_at: { gte: windowStart } });
  } else if (query.filter === 'window_closed') {
    clauses.push({
      OR: [{ last_inbound_at: null }, { last_inbound_at: { lt: windowStart } }],
    });
  }

  return clauses.length === 0 ? {} : { AND: clauses };
}

export async function listWhatsappConversations(
  db: Db,
  query: WhatsappConversationListQuery,
): Promise<WhatsappConversationListResponse> {
  const now = new Date();
  const settings = await getResolvedWhatsappSettings(db, getWhatsappAccountId());
  const windowStart = new Date(now.getTime() - settings.window_hours * 3_600_000);
  const where = conversationWhere(query, windowStart);
  const scopeWhere = {
    account_id: getWhatsappAccountId(),
    ...inboxAudienceWhere(query),
  };

  const [total, rows, unread, openWindowTotal] = await Promise.all([
    db.wa_conversations.count({ where }),
    db.wa_conversations.findMany({
      where,
      include: {
        contact: {
          select: { full_name: true, is_suppressed: true },
        },
      },
      orderBy: [{ last_message_at: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    db.wa_conversations.aggregate({
      where: scopeWhere,
      _sum: { unread_count: true },
    }),
    db.wa_conversations.count({
      where: {
        ...scopeWhere,
        last_inbound_at: { gte: windowStart },
      },
    }),
  ]);

  return {
    items: rows.map((row) => toWhatsappConversation(row, settings.window_hours)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
    unread_total: unread._sum.unread_count ?? 0,
    open_window_total: openWindowTotal,
  };
}

export async function getWhatsappConversationThread(
  db: Db,
  conversationId: string,
  before?: string,
): Promise<WhatsappConversationThreadResponse> {
  const now = new Date();
  const [settings, conversation] = await Promise.all([
    getResolvedWhatsappSettings(db, getWhatsappAccountId()),
    db.wa_conversations.findFirst({
      where: { id: conversationId, account_id: getWhatsappAccountId() },
      include: {
        contact: {
          select: { full_name: true, is_suppressed: true },
        },
      },
    }),
  ]);

  if (conversation === null) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  const beforeDate = before === undefined ? null : new Date(before);
  const [messageRows, noteRows] = await Promise.all([
    db.wa_messages.findMany({
      where: {
        account_id: getWhatsappAccountId(),
        conversation_id: conversationId,
        direction: { in: ['inbound', 'outbound'] },
        ...(beforeDate === null ? {} : { sent_at: { lt: beforeDate } }),
      },
      orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
      take: messagesPerPage + 1,
      select: {
        id: true,
        direction: true,
        kind: true,
        body: true,
        media_id: true,
        mime_type: true,
        file_name: true,
        storage_key: true,
        download_status: true,
        wamid: true,
        status: true,
        error_code: true,
        error_message: true,
        sent_by: true,
        sent_at: true,
        created_at: true,
        buttons: true,
        template: { select: { buttons: true } },
      },
    }),
    db.wa_messages.findMany({
      where: {
        account_id: getWhatsappAccountId(),
        conversation_id: conversationId,
        direction: 'note',
      },
      orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
      take: notesPerPage,
      select: {
        id: true,
        body: true,
        sent_by: true,
        created_at: true,
      },
    }),
  ]);

  const expiresAt = windowExpiry(conversation.last_inbound_at, settings.window_hours);
  const messages = await Promise.all(
    messageRows.slice(0, messagesPerPage).map(async (row) => {
      let localUrl: string | null = null;

      if (row.download_status === 'stored' && row.storage_key !== null) {
        try {
          localUrl = await presignObjectPreview(row.storage_key);
        } catch {
          localUrl = null;
        }
      }

      return toInboxMessage(row, localUrl);
    }),
  );

  return {
    conversation: toWhatsappConversation(conversation, settings.window_hours),
    window: {
      is_open: expiresAt !== null && expiresAt.getTime() > now.getTime(),
      expires_at: expiresAt?.toISOString() ?? null,
    },
    messages,
    notes: noteRows.map(toInboxNote).map((row) => ({
      note_id: row.note_id,
      body: row.body ?? '',
      author: row.sent_by,
      created_at: row.created_at.toISOString(),
    })),
    has_more: messageRows.length > messagesPerPage,
  };
}

export async function createWhatsappConversationNote(
  db: Db,
  conversationId: string,
  input: WhatsappConversationNoteCreate,
): Promise<WhatsappConversationNoteCreateResponse> {
  const conversation = await db.wa_conversations.findFirst({
    where: { id: conversationId, account_id: getWhatsappAccountId() },
    select: { id: true },
  });

  if (conversation === null) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  const note = await db.wa_messages.create({
    data: {
      account_id: getWhatsappAccountId(),
      conversation_id: conversation.id,
      direction: 'note',
      kind: 'note',
      body: input.body,
      sent_by: 'admin',
      sent_at: new Date(),
    },
  });

  publishWhatsappInboxEvent({ conversation_id: conversation.id, scope: 'thread' });

  return {
    note_id: note.id,
    created_at: note.created_at.toISOString(),
  };
}

export async function deleteWhatsappConversationNote(
  db: Db,
  conversationId: string,
  noteId: string,
): Promise<void> {
  const deleted = await db.wa_messages.deleteMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: noteId,
      conversation_id: conversationId,
      direction: 'note',
    },
  });

  if (deleted.count === 0) {
    throw new ApiError('NOTE_NOT_FOUND', 'Note not found.');
  }

  publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });
}

export async function retryWhatsappConversationMedia(
  db: Db,
  conversationId: string,
  messageId: string,
  options: {
    fetchMedia?: (mediaId: string) => Promise<GraphMediaDownload>;
    storeMedia?: (
      key: string,
      bytes: Uint8Array,
      contentType: string | null,
    ) => Promise<void>;
  } = {},
): Promise<WhatsappMediaRetryResponse> {
  const message = await db.wa_messages.findFirst({
    where: {
      account_id: getWhatsappAccountId(),
      id: messageId,
      conversation_id: conversationId,
      direction: 'inbound',
    },
    select: {
      id: true,
      media_id: true,
      download_status: true,
    },
  });

  if (message === null || message.media_id === null) {
    throw new ApiError('MESSAGE_NOT_FOUND', 'Message not found.');
  }

  if (message.download_status === 'stored') {
    return { download_status: 'stored' };
  }

  let download: GraphMediaDownload;

  try {
    download = await (options.fetchMedia ?? ((mediaId) => fetchInboundMedia(db, mediaId)))(
      message.media_id,
    );
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof GraphRequestError && error.status === 404) {
      await db.wa_messages.update({
        where: { id: message.id },
        data: {
          download_status: 'expired',
          download_error_code: null,
          storage_key: null,
        },
      });
      publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });
      throw new ApiError('MEDIA_EXPIRED', 'Meta no longer serves this media file.');
    }

    if (error instanceof GraphRequestError && error.code === 'MEDIA_TOO_LARGE') {
      await db.wa_messages.update({
        where: { id: message.id },
        data: {
          download_status: 'failed',
          download_error_code: 'MEDIA_TOO_LARGE',
        },
      });
      publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });
      throw new ApiError('MEDIA_TOO_LARGE', 'Media is larger than 16 MB.');
    }

    await db.wa_messages.update({
      where: { id: message.id },
      data: { download_status: 'failed' },
    });
    publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });

    return { download_status: 'failed' };
  }

  const storageKey = inboundMediaStorageKey(conversationId, message.id);

  try {
    await (options.storeMedia ?? putObject)(
      storageKey,
      download.bytes,
      download.contentType,
    );
  } catch {
    await db.wa_messages.update({
      where: { id: message.id },
      data: { download_status: 'failed' },
    });
    publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });

    return { download_status: 'failed' };
  }

  await db.wa_messages.update({
    where: { id: message.id },
    data: {
      storage_key: storageKey,
      mime_type: download.contentType,
      download_status: 'stored',
    },
  });
  publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'thread' });

  return { download_status: 'stored' };
}

export async function markWhatsappConversationRead(
  db: Db,
  conversationId: string,
): Promise<void> {
  const updated = await db.wa_conversations.updateMany({
    where: { id: conversationId, account_id: getWhatsappAccountId() },
    data: { unread_count: 0 },
  });

  if (updated.count === 0) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'inbox' });
}

export async function setWhatsappConversationState(
  db: Db,
  conversationId: string,
  input: WhatsappConversationStateUpdate,
): Promise<WhatsappConversation> {
  const now = new Date();
  const existing = await db.wa_conversations.findFirst({
    where: { id: conversationId, account_id: getWhatsappAccountId() },
    select: { id: true },
  });

  if (existing === null) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  const [settings, conversation] = await Promise.all([
    getResolvedWhatsappSettings(db, getWhatsappAccountId()),
    db.wa_conversations.update({
      where: { id: conversationId },
      data: { is_open: input.is_open, updated_at: now },
      include: {
        contact: {
          select: { full_name: true, is_suppressed: true },
        },
      },
    }),
  ]);

  publishWhatsappInboxEvent({ conversation_id: conversationId, scope: 'inbox' });

  return toWhatsappConversation(conversation, settings.window_hours);
}

function hasMediaTemplateHeader(header: unknown): boolean {
  if (header === null) {
    return false;
  }

  if (typeof header !== 'object' || Array.isArray(header)) {
    return true;
  }

  return !('type' in header) || header.type !== 'text';
}

function metaSendFailure(error: unknown): ApiError {
  if (error instanceof GraphRequestError) {
    const code = error.code === null ? null : String(error.code);
    const codeLabel = code === null ? '' : ` (code ${code})`;

    return new ApiError(
      'META_SEND_FAILED',
      `Meta rejected the WhatsApp message${codeLabel}: ${error.message.slice(0, 1000)}`,
    );
  }

  return new ApiError('META_SEND_FAILED', 'The message could not be sent to Meta.');
}

export async function sendWhatsappConversationMessage(
  db: Db,
  conversationId: string,
  input: WhatsappConversationMessageSend,
  options: {
    sender?: WhatsappSender;
    now?: Date;
    sentBy?: string;
  } = {},
): Promise<WhatsappConversationMessageSendResponse> {
  const now = options.now ?? new Date();
  const [settings, conversation] = await Promise.all([
    getResolvedWhatsappSettings(db, getWhatsappAccountId()),
    db.wa_conversations.findFirst({
      where: { id: conversationId, account_id: getWhatsappAccountId() },
      select: {
        id: true,
        phone_e164: true,
        last_inbound_at: true,
        contact: {
          select: {
            id: true,
            audience_id: true,
            is_suppressed: true,
            last_marketing_sent_at: true,
            unanswered_marketing_count: true,
          },
        },
      },
    }),
  ]);

  if (conversation === null) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  if (conversation.contact.is_suppressed) {
    throw new ApiError('CONTACT_SUPPRESSED', 'This contact opted out of WhatsApp messages.');
  }

  if (conversation.contact.audience_id !== null) {
    const contactAudience = await db.wa_audiences.findFirst({
      where: { id: conversation.contact.audience_id, account_id: getWhatsappAccountId() },
      select: { is_active: true },
    });

    if (contactAudience?.is_active === false) {
      throw new ApiError('AUDIENCE_INACTIVE', 'This audience is inactive.');
    }
  }

  const health =
    settings.whatsapp_phone_number_id === null
      ? null
      : await db.wa_number_health.findFirst({
          where: {
            account_id: getWhatsappAccountId(),
            phone_number_id: settings.whatsapp_phone_number_id,
          },
          orderBy: { checked_at: 'desc' },
          select: { is_send_blocked: true },
        });

  if (health?.is_send_blocked === true) {
    throw new ApiError('SEND_BLOCKED', 'Sending is blocked because number quality is not GREEN.');
  }

  let kind: 'text' | 'template';
  let body: string;
  let templateId: string | null = null;
  let buttons: WhatsappTemplate['buttons'] = [];
  let marketing = false;
  let templateSend: {
    name: string;
    language: string;
    components: Array<Record<string, unknown>>;
  } | null = null;

  if (input.kind === 'text') {
    const windowStart = now.getTime() - settings.window_hours * 3_600_000;

    if (
      conversation.last_inbound_at === null ||
      conversation.last_inbound_at.getTime() <= windowStart
    ) {
      throw new ApiError(
        'WINDOW_CLOSED',
        'The customer-service window is closed. Send an approved template instead.',
      );
    }

    kind = 'text';
    body = input.body;
  } else {
    const template = await db.wa_templates.findFirst({
      where: { id: input.template_id, account_id: getWhatsappAccountId() },
      select: {
        id: true,
        audience_id: true,
        name: true,
        language: true,
        category: true,
        status: true,
        header: true,
        body: true,
        variable_count: true,
        buttons: true,
      },
    });

    if (template === null || template.status !== 'approved') {
      throw new ApiError(
        'TEMPLATE_NOT_APPROVED',
        'Choose a template that Meta has approved before sending.',
      );
    }

    if (
      conversation.contact.audience_id === null ||
      template.audience_id !== conversation.contact.audience_id
    ) {
      throw new ApiError(
        'TEMPLATE_NOT_APPROVED',
        'Choose an approved template assigned to this contact’s audience.',
      );
    }

    if (hasMediaTemplateHeader(template.header)) {
      throw new ApiError(
        'MEDIA_TEMPLATE_UNSUPPORTED',
        'Templates with image or video headers are not supported yet.',
      );
    }

    const parsedButtons = whatsappTemplateButtonSchema.array().safeParse(template.buttons);
    const dynamicButtonIndices = parsedButtons.success
      ? parsedButtons.data.flatMap((button, index) =>
          button.type === 'URL' && button.url.trimEnd().endsWith('{{1}}') ? [index] : [],
        )
      : [];
    const buttonIndices = input.button_variables.map((variable) => variable.button_index);
    const buttonsValid =
      parsedButtons.success &&
      input.button_variables.length === dynamicButtonIndices.length &&
      new Set(buttonIndices).size === buttonIndices.length &&
      dynamicButtonIndices.every((index) => buttonIndices.includes(index)) &&
      input.button_variables.every(
        (variable) => variable.value.trim().length > 0 && !/\s/.test(variable.value),
      );

    if (!buttonsValid) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        'Provide one value without spaces for every URL button in this template.',
      );
    }

    if (
      input.variables.length !== template.variable_count ||
      input.variables.some((value) => value.trim().length === 0)
    ) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        `Fill exactly ${template.variable_count} template variable${
          template.variable_count === 1 ? '' : 's'
        }.`,
      );
    }

    marketing = template.category === 'MARKETING';

    if (
      marketing &&
      (conversation.contact.unanswered_marketing_count >= 5 ||
        (conversation.contact.last_marketing_sent_at !== null &&
          now.getTime() - conversation.contact.last_marketing_sent_at.getTime() <
            settings.marketing_cap_hours * 3_600_000))
    ) {
      throw new ApiError(
        'FREQUENCY_CAP_EXCEEDED',
        'This contact reached the marketing message limit. Try again later.',
      );
    }

    const snapshotVariables = {
      body: input.variables,
      button: input.button_variables,
    };

    kind = 'template';
    templateId = template.id;
    body = renderTemplateBody(template.body, input.variables);
    buttons = resolveTemplateButtons(snapshotVariables, template.buttons);
    templateSend = {
      name: template.name,
      language: template.language,
      components: buildTemplateComponents(snapshotVariables, template.buttons),
    };
  }

  const sender = options.sender ?? whatsappSenderFor(settings);

  if (sender === null) {
    throw new ApiError(
      'WHATSAPP_NOT_CONFIGURED',
      'WhatsApp sending is not configured. Add the phone number and access token in Settings.',
    );
  }

  const to = conversation.phone_e164.replace(/^\+/, '');
  let result: GraphSendResult;

  try {
    if (input.kind === 'text') {
      result = await sender.sendText({ to, body });
    } else {
      if (templateSend === null) {
        throw new ApiError('TEMPLATE_NOT_APPROVED', 'Choose an approved template before sending.');
      }

      result = await sender.sendTemplate({
        to,
        templateName: templateSend.name,
        language: templateSend.language,
        components: templateSend.components,
      });
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw metaSendFailure(error);
  }

  const message = await db.$transaction(async (transaction) => {
    await transaction.wa_conversations.update({
      where: { id: conversation.id },
      data: {
        last_message_at: now,
        last_message_preview: body.slice(0, 160),
        updated_at: now,
      },
    });

    const created = await transaction.wa_messages.create({
      data: {
        account_id: getWhatsappAccountId(),
        conversation_id: conversation.id,
        direction: 'outbound',
        kind,
        body,
        buttons: buttons as unknown as Prisma.InputJsonValue,
        wamid: result.messageId,
        status: 'sent',
        template_id: templateId,
        sent_by: options.sentBy ?? 'admin',
        sent_at: now,
      },
    });

    await transaction.wa_contacts.update({
      where: { id: conversation.contact.id },
      data: {
        last_sent_at: now,
        last_interaction_at: now,
        updated_at: now,
      },
    });

    return created;
  });

  publishWhatsappInboxEvent({ conversation_id: conversation.id, scope: 'inbox' });

  const expiresAt = windowExpiry(conversation.last_inbound_at, settings.window_hours);

  return {
    message_id: message.id,
    wamid: result.messageId,
    status: 'sent',
    window_expires_at: expiresAt?.toISOString() ?? null,
  };
}
