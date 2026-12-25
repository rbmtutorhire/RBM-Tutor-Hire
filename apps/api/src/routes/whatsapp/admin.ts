import {
  whatsappAudienceAssignSchema,
  whatsappAudienceCreateSchema,
  whatsappAudienceUpdateSchema,
  whatsappCampaignActionSchema,
  whatsappCampaignCreateSchema,
  whatsappCampaignListQuerySchema,
  whatsappCampaignPreviewSchema,
  whatsappContactArchiveSchema,
  whatsappContactBulkTagsSchema,
  whatsappContactCreateSchema,
  whatsappContactListQuerySchema,
  whatsappContactRestoreSchema,
  whatsappContactUpdateSchema,
  whatsappConversationListQuerySchema,
  whatsappConversationMessageSendSchema,
  whatsappConversationNoteCreateSchema,
  whatsappConversationStateUpdateSchema,
  whatsappConversationThreadQuerySchema,
  whatsappImportListQuerySchema,
  whatsappImportMappingSchema,
  whatsappImportTagsSchema,
  whatsappRecipientListQuerySchema,
  whatsappSettingsUpdateSchema,
  whatsappTagActionSchema,
  whatsappTagCreateSchema,
  whatsappTemplateCreateSchema,
  whatsappTemplateListQuerySchema,
  whatsappTemplateUpdateSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { getDb } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { parseBody, parseQuery } from '../../lib/validation.js';
import { requireAdmin, requireAuth, requirePagePermission } from '../../middleware/auth.js';
import {
  actOnWhatsappCampaign,
  createWhatsappCampaign,
  getWhatsappCampaign,
  getWhatsappNumberHealth,
  getWhatsappSummary,
  listWhatsappCampaignRecipients,
  listWhatsappCampaigns,
  previewWhatsappCampaign,
  syncWhatsappNumberHealth,
} from '../../services/whatsapp/campaigns.js';
import {
  createWhatsappConversationNote,
  deleteWhatsappConversationNote,
  getWhatsappConversationThread,
  listWhatsappConversations,
  markWhatsappConversationRead,
  retryWhatsappConversationMedia,
  sendWhatsappConversationMessage,
  setWhatsappConversationState,
} from '../../services/whatsapp/conversations.js';
import {
  archiveWhatsappContacts,
  bulkUpdateWhatsappContactTags,
  createWhatsappContact,
  createWhatsappTag,
  getWhatsappContact,
  listWhatsappContactTags,
  listWhatsappContacts,
  mutateWhatsappTag,
  restoreWhatsappContacts,
  updateWhatsappContact,
} from '../../services/whatsapp/contacts.js';
import {
  commitWhatsappImport,
  listWhatsappImports,
  previewWhatsappImport,
} from '../../services/whatsapp/import.js';
import {
  getPublicWhatsappSettings,
  updateWhatsappSettings,
} from '../../services/whatsapp/settings.js';
import {
  registerWhatsappEventStream,
  subscribeWhatsappInboxEvents,
} from '../../services/whatsapp/events.js';
import {
  assignWhatsappTemplateAudience,
  createWhatsappTemplate,
  disableWhatsappTemplate,
  getWhatsappTemplate,
  listWhatsappTemplates,
  submitWhatsappTemplate,
  syncWhatsappTemplate,
  updateWhatsappTemplate,
} from '../../services/whatsapp/templates.js';
import { resolveWhatsappAccount } from '../../services/whatsapp/accounts.js';
import {
  getWhatsappAccountId,
  runWithWhatsappAccount,
} from '../../services/whatsapp/account-context.js';
import { runWithWhatsappAudience } from '../../services/whatsapp/audience-context.js';
import {
  createWhatsappAudience,
  listWhatsappAudiences,
  resolveWhatsappAudience,
  updateWhatsappAudience,
} from '../../services/whatsapp/audiences.js';

export const whatsappAdminRouter: ReturnType<typeof Router> = Router();

whatsappAdminRouter.use(requireAuth, requireAdmin, requirePagePermission('whatsapp_marketing'));
whatsappAdminRouter.use(async (request, _response, next) => {
  const rawAccountId = request.query['account_id'];
  let accountId: string | undefined;

  if (rawAccountId !== undefined) {
    if (typeof rawAccountId !== 'string' || !z.uuid().safeParse(rawAccountId).success) {
      throw ApiError.validation([{ field: 'account_id', issue: 'must be a valid UUID' }]);
    }

    accountId = rawAccountId;
  }

  const account = await resolveWhatsappAccount(getDb(), accountId);

  if (request.method !== 'GET' && request.method !== 'HEAD' && !account.is_active) {
    throw new ApiError('ACCOUNT_INACTIVE', 'This WhatsApp account is inactive.');
  }

  const rawAudienceId = request.query['audience_id'];
  let selectedAudienceId: string | undefined;

  if (rawAudienceId !== undefined) {
    if (typeof rawAudienceId !== 'string' || !z.uuid().safeParse(rawAudienceId).success) {
      throw ApiError.validation([{ field: 'audience_id', issue: 'must be a valid UUID' }]);
    }

    selectedAudienceId = rawAudienceId;
  }

  const audience = await resolveWhatsappAudience(getDb(), account.id, selectedAudienceId);

  runWithWhatsappAccount(account, () => runWithWhatsappAudience(audience, () => next()));
});

const contactIdSchema = z.uuid();
const maximumFileSize = 5 * 1024 * 1024;

function campaignIdFrom(request: Request): string {
  const campaignId = contactIdSchema.safeParse(request.params.id);

  if (!campaignId.success) {
    throw new ApiError('CAMPAIGN_NOT_FOUND', 'Campaign not found.');
  }

  return campaignId.data;
}

function conversationIdFrom(request: Request): string {
  const conversationId = contactIdSchema.safeParse(request.params.id);

  if (!conversationId.success) {
    throw new ApiError('CONVERSATION_NOT_FOUND', 'Conversation not found.');
  }

  return conversationId.data;
}

function messageIdFrom(request: Request): string {
  const messageId = contactIdSchema.safeParse(request.params.message_id);

  if (!messageId.success) {
    throw new ApiError('MESSAGE_NOT_FOUND', 'Message not found.');
  }

  return messageId.data;
}

function noteIdFrom(request: Request): string {
  const noteId = contactIdSchema.safeParse(request.params.note_id);

  if (!noteId.success) {
    throw new ApiError('NOTE_NOT_FOUND', 'Note not found.');
  }

  return noteId.data;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maximumFileSize, files: 1 },
});

function parseImportTags(request: Request): string[] {
  const rawTags = request.body.tags;

  if (rawTags === undefined || rawTags === '') {
    return [];
  }

  if (typeof rawTags !== 'string') {
    throw ApiError.validation([{ field: 'tags', issue: 'must be a JSON array' }]);
  }

  let decoded: unknown;

  try {
    decoded = JSON.parse(rawTags);
  } catch {
    throw ApiError.validation([{ field: 'tags', issue: 'must be valid JSON' }]);
  }

  const tags = whatsappImportTagsSchema.safeParse(decoded);

  if (!tags.success) {
    throw ApiError.validation(
      tags.error.issues.map((issue) => ({
        field: issue.path.length === 0 ? 'tags' : `tags.${issue.path.join('.')}`,
        issue: issue.message,
      })),
    );
  }

  return tags.data;
}

function parseMultipartUpload(request: Request): {
  file: Express.Multer.File;
  mapping: z.infer<typeof whatsappImportMappingSchema>;
  optIn: boolean;
  tags: string[];
} {
  if (request.file === undefined) {
    throw ApiError.validation([{ field: 'file', issue: 'is required' }]);
  }

  if (request.file.size > maximumFileSize) {
    throw ApiError.validation([{ field: 'file', issue: 'must be at most 5 MB' }]);
  }

  const rawMapping = typeof request.body.mapping === 'string' ? request.body.mapping : '';

  let decoded: unknown;

  try {
    decoded = JSON.parse(rawMapping);
  } catch {
    throw ApiError.validation([{ field: 'mapping', issue: 'must be valid JSON' }]);
  }

  const mapping = whatsappImportMappingSchema.safeParse(decoded);

  if (!mapping.success) {
    throw ApiError.validation(
      mapping.error.issues.map((issue) => ({
        field: issue.path.length === 0 ? 'mapping' : `mapping.${issue.path.join('.')}`,
        issue: issue.message,
      })),
    );
  }

  return {
    file: request.file,
    mapping: mapping.data,
    optIn: request.body.opt_in === 'true',
    tags: parseImportTags(request),
  };
}

function uploadCsv(request: Request, response: Response, next: (error?: unknown) => void): void {
  upload.single('file')(request, response, (error: unknown) => {
    if (error !== undefined) {
      if (
        error instanceof multer.MulterError &&
        (error.code === 'LIMIT_FILE_SIZE' || error.code === 'LIMIT_UNEXPECTED_FILE')
      ) {
        next(
          ApiError.validation([{ field: 'file', issue: 'must be one CSV file of at most 5 MB' }]),
        );
        return;
      }

      next(error);
      return;
    }

    next();
  });
}

const uploadCsvMiddleware: RequestHandler = (request, response, next) => {
  uploadCsv(request, response, next);
};

whatsappAdminRouter.get('/audiences', async (_request, response) => {
  const audiences = await listWhatsappAudiences(getDb(), getWhatsappAccountId());

  response.status(200).json({ success: true, data: { audiences } });
});

whatsappAdminRouter.post('/audiences', async (request, response) => {
  const input = parseBody(whatsappAudienceCreateSchema, request);
  const audience = await createWhatsappAudience(getDb(), getWhatsappAccountId(), input);

  response.status(201).json({ success: true, data: audience });
});

whatsappAdminRouter.put('/audiences/:id', async (request, response) => {
  const audienceId = contactIdSchema.safeParse(request.params.id);

  if (!audienceId.success) {
    throw new ApiError('AUDIENCE_NOT_FOUND', 'Audience not found.');
  }

  const input = parseBody(whatsappAudienceUpdateSchema, request);
  const audience = await updateWhatsappAudience(
    getDb(),
    getWhatsappAccountId(),
    audienceId.data,
    input,
  );

  response.status(200).json({ success: true, data: audience });
});

whatsappAdminRouter.post(
  '/contacts/import/preview',
  uploadCsvMiddleware,
  async (request, response) => {
    const input = parseMultipartUpload(request);
    const preview = await previewWhatsappImport(getDb(), input.file.buffer, input.mapping);

    response.status(200).json({ success: true, data: preview });
  },
);

whatsappAdminRouter.post('/contacts/import', uploadCsvMiddleware, async (request, response) => {
  const input = parseMultipartUpload(request);
  const result = await commitWhatsappImport(
    getDb(),
    input.file.buffer,
    input.mapping,
    input.file.originalname,
    input.file.size,
    input.optIn,
    input.tags,
  );

  response.status(201).json({ success: true, data: result });
});

whatsappAdminRouter.get('/imports', async (request, response) => {
  const query = parseQuery(whatsappImportListQuerySchema, request);
  const result = await listWhatsappImports(getDb(), query);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.get('/tags', async (_request, response) => {
  const result = await listWhatsappContactTags(getDb());

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/tags', async (request, response) => {
  const input = parseBody(whatsappTagCreateSchema, request);
  const result = await createWhatsappTag(getDb(), input);

  response.status(201).json({ success: true, data: result });
});

whatsappAdminRouter.post('/tags/action', async (request, response) => {
  const input = parseBody(whatsappTagActionSchema, request);
  const result = await mutateWhatsappTag(getDb(), input);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.get('/contacts', async (request, response) => {
  const query = parseQuery(whatsappContactListQuerySchema, request);
  const result = await listWhatsappContacts(getDb(), query);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/contacts', async (request, response) => {
  const input = parseBody(whatsappContactCreateSchema, request);
  const contact = await createWhatsappContact(getDb(), input);

  response.status(201).json({ success: true, data: contact });
});

whatsappAdminRouter.post('/contacts/archive', async (request, response) => {
  const input = parseBody(whatsappContactArchiveSchema, request);
  const result = await archiveWhatsappContacts(getDb(), input);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/contacts/restore', async (request, response) => {
  const input = parseBody(whatsappContactRestoreSchema, request);
  const result = await restoreWhatsappContacts(getDb(), input);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/contacts/tags', async (request, response) => {
  const input = parseBody(whatsappContactBulkTagsSchema, request);
  const result = await bulkUpdateWhatsappContactTags(getDb(), input);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.get('/contacts/:id', async (request, response) => {
  const contactId = contactIdSchema.safeParse(request.params.id);

  if (!contactId.success) {
    throw new ApiError('CONTACT_NOT_FOUND', 'Contact not found.');
  }

  const contact = await getWhatsappContact(getDb(), contactId.data);

  response.status(200).json({ success: true, data: contact });
});

whatsappAdminRouter.put('/contacts/:id', async (request, response) => {
  const contactId = contactIdSchema.safeParse(request.params.id);

  if (!contactId.success) {
    throw new ApiError('CONTACT_NOT_FOUND', 'Contact not found.');
  }

  if (typeof request.body === 'object' && request.body !== null && 'phone_e164' in request.body) {
    throw new ApiError('PHONE_IMMUTABLE', 'A contact phone number cannot be changed.', {
      fields: [{ field: 'phone_e164', issue: 'cannot be changed' }],
    });
  }

  const input = parseBody(whatsappContactUpdateSchema, request);
  const contact = await updateWhatsappContact(getDb(), contactId.data, input);

  response.status(200).json({ success: true, data: contact });
});

whatsappAdminRouter.get('/templates', async (request, response) => {
  const query = parseQuery(whatsappTemplateListQuerySchema, request);
  const result = await listWhatsappTemplates(getDb(), query);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/templates', async (request, response) => {
  const input = parseBody(whatsappTemplateCreateSchema, request);
  const template = await createWhatsappTemplate(getDb(), input);

  response.status(201).json({ success: true, data: template });
});

whatsappAdminRouter.get('/templates/:id', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const template = await getWhatsappTemplate(getDb(), templateId.data);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.put('/templates/:id', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const input = parseBody(whatsappTemplateUpdateSchema, request);
  const template = await updateWhatsappTemplate(getDb(), templateId.data, input);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.post('/templates/:id/submit', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const template = await submitWhatsappTemplate(getDb(), templateId.data);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.post('/templates/:id/sync', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const template = await syncWhatsappTemplate(getDb(), templateId.data, request.log);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.post('/templates/:id/disable', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const template = await disableWhatsappTemplate(getDb(), templateId.data);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.post('/templates/:id/audience', async (request, response) => {
  const templateId = contactIdSchema.safeParse(request.params.id);

  if (!templateId.success) {
    throw new ApiError('TEMPLATE_NOT_FOUND', 'Template not found.');
  }

  const input = parseBody(whatsappAudienceAssignSchema, request);
  const template = await assignWhatsappTemplateAudience(getDb(), templateId.data, input);

  response.status(200).json({ success: true, data: template });
});

whatsappAdminRouter.get('/settings', async (_request, response) => {
  const settings = await getPublicWhatsappSettings(getDb());

  response.status(200).json({ success: true, data: settings });
});

whatsappAdminRouter.put('/settings', async (request, response) => {
  const input = parseBody(whatsappSettingsUpdateSchema, request);
  const settings = await updateWhatsappSettings(
    getDb(),
    input,
    typeof response.locals.userId === 'string' ? response.locals.userId : undefined,
  );

  response.status(200).json({ success: true, data: settings });
});

whatsappAdminRouter.get('/summary', async (_request, response) => {
  const summary = await getWhatsappSummary(getDb());

  response.status(200).json({ success: true, data: summary });
});

whatsappAdminRouter.get('/events', (request, response) => {
  response.status(200);
  response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  response.setHeader('Cache-Control', 'no-cache, no-transform');
  response.setHeader('Connection', 'keep-alive');
  response.setHeader('X-Accel-Buffering', 'no');
  response.flushHeaders();
  response.write('retry: 5000\n: connected\n\n');

  let cleanedUp = false;
  let unsubscribe = (): void => {};
  let unregister = (): void => {};
  const timers: { heartbeat?: NodeJS.Timeout } = {};

  function cleanup(): void {
    if (cleanedUp) {
      return;
    }

    cleanedUp = true;
    unsubscribe();
    unregister();

    if (timers.heartbeat !== undefined) {
      clearInterval(timers.heartbeat);
    }
  }

  function close(): void {
    cleanup();

    if (!response.writableEnded) {
      response.end();
    }
  }

  function write(chunk: string): void {
    if (cleanedUp || response.writableEnded) {
      return;
    }

    try {
      response.write(chunk);
    } catch {
      close();
    }
  }

  const streamAccountId = getWhatsappAccountId();
  unsubscribe = subscribeWhatsappInboxEvents((event) => {
    if (event.account_id !== streamAccountId) {
      return;
    }

    write(`data: ${JSON.stringify(event)}\n\n`);
  });
  unregister = registerWhatsappEventStream(close);
  timers.heartbeat = setInterval(() => write(': heartbeat\n\n'), 15_000);
  timers.heartbeat.unref?.();

  request.on('aborted', cleanup);
  response.on('close', cleanup);
});

whatsappAdminRouter.get('/number-health', async (_request, response) => {
  const health = await getWhatsappNumberHealth(getDb());

  response.status(200).json({ success: true, data: health });
});

whatsappAdminRouter.post('/number-health/sync', async (request, response) => {
  const health = await syncWhatsappNumberHealth(getDb(), request.log);

  response.status(200).json({ success: true, data: health });
});

whatsappAdminRouter.get('/conversations', async (request, response) => {
  const query = parseQuery(whatsappConversationListQuerySchema, request);
  const result = await listWhatsappConversations(getDb(), query);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.get('/conversations/:id', async (request, response) => {
  const query = parseQuery(whatsappConversationThreadQuerySchema, request);
  const thread = await getWhatsappConversationThread(
    getDb(),
    conversationIdFrom(request),
    query.before,
  );

  response.status(200).json({ success: true, data: thread });
});

whatsappAdminRouter.post('/conversations/:id/messages', async (request, response) => {
  const input = parseBody(whatsappConversationMessageSendSchema, request);
  const result = await sendWhatsappConversationMessage(getDb(), conversationIdFrom(request), input);

  response.status(201).json({ success: true, data: result });
});

whatsappAdminRouter.post('/conversations/:id/notes', async (request, response) => {
  const input = parseBody(whatsappConversationNoteCreateSchema, request);
  const result = await createWhatsappConversationNote(getDb(), conversationIdFrom(request), input);

  response.status(201).json({ success: true, data: result });
});

whatsappAdminRouter.delete('/conversations/:id/notes/:note_id', async (request, response) => {
  await deleteWhatsappConversationNote(getDb(), conversationIdFrom(request), noteIdFrom(request));

  response.status(204).send();
});

whatsappAdminRouter.post(
  '/conversations/:id/media/:message_id/retry',
  async (request, response) => {
    const result = await retryWhatsappConversationMedia(
      getDb(),
      conversationIdFrom(request),
      messageIdFrom(request),
    );

    response.status(200).json({ success: true, data: result });
  },
);

whatsappAdminRouter.post('/conversations/:id/read', async (request, response) => {
  await markWhatsappConversationRead(getDb(), conversationIdFrom(request));

  response.status(204).send();
});

whatsappAdminRouter.post('/conversations/:id/state', async (request, response) => {
  const input = parseBody(whatsappConversationStateUpdateSchema, request);
  const conversation = await setWhatsappConversationState(
    getDb(),
    conversationIdFrom(request),
    input,
  );

  response.status(200).json({ success: true, data: conversation });
});

whatsappAdminRouter.get('/campaigns', async (request, response) => {
  const query = parseQuery(whatsappCampaignListQuerySchema, request);
  const result = await listWhatsappCampaigns(getDb(), query);

  response.status(200).json({ success: true, data: result });
});

whatsappAdminRouter.post('/campaigns', async (request, response) => {
  const input = parseBody(whatsappCampaignCreateSchema, request);
  const campaign = await createWhatsappCampaign(getDb(), input);

  response.status(201).json({ success: true, data: campaign });
});

whatsappAdminRouter.post('/campaigns/preview', async (request, response) => {
  const input = parseBody(whatsappCampaignPreviewSchema, request);
  const preview = await previewWhatsappCampaign(getDb(), input);

  response.status(200).json({ success: true, data: preview });
});

whatsappAdminRouter.get('/campaigns/:id', async (request, response) => {
  const campaign = await getWhatsappCampaign(getDb(), campaignIdFrom(request));

  response.status(200).json({ success: true, data: campaign });
});

whatsappAdminRouter.post('/campaigns/:id/action', async (request, response) => {
  const input = parseBody(whatsappCampaignActionSchema, request);
  const campaign = await actOnWhatsappCampaign(getDb(), campaignIdFrom(request), input);

  response.status(200).json({ success: true, data: campaign });
});

whatsappAdminRouter.get('/campaigns/:id/recipients', async (request, response) => {
  const query = parseQuery(whatsappRecipientListQuerySchema, request);
  const result = await listWhatsappCampaignRecipients(getDb(), campaignIdFrom(request), query);

  if (result.format === 'csv') {
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="campaign-recipients.csv"');
    response.status(200).send(result.csv);
    return;
  }

  response.status(200).json({ success: true, data: result.data });
});
