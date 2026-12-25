import {
  notificationTypeCatalog,
  type AdminNotification,
  type AdminNotificationListQuery,
  type AdminNotificationListResponse,
  type AdminNotificationTemplate,
  type AdminNotificationTemplateCreateRequest,
  type AdminNotificationTemplateListQuery,
  type AdminNotificationTemplateListResponse,
  type AdminNotificationTemplateUpdateRequest,
  type NotificationApprovalStatus,
  type NotificationChannel,
  type NotificationChannelSetting,
  type NotificationRole,
  type NotificationRoleSetting,
  type NotificationSettingsResponse,
  type NotificationSettingsUpdateRequest,
  type NotificationStatus,
  type NotificationTemplateProvider,
  type NotificationTypeSetting,
} from '@rbm/contracts';

import type { Prisma } from '../generated/prisma/client.js';
import { getDb, type Db } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

const roleOrder: readonly NotificationRole[] = ['admin', 'teacher', 'school'];
const channelOrder: readonly NotificationChannel[] = ['email', 'in_app', 'whatsapp'];

export const protectedNotificationKeys = new Set<string>(
  notificationTypeCatalog
    .filter((entry) => entry.is_protected)
    .map((entry) => entry.key),
);

const notificationTypeByKey = new Map<string, (typeof notificationTypeCatalog)[number]>(
  notificationTypeCatalog.map((entry) => [entry.key, entry]),
);

const notificationInclude = {
  users: { select: { role: true } },
  notification_templates: true,
} satisfies Prisma.notification_logsInclude;

type AdminNotificationRow = Prisma.notification_logsGetPayload<{
  include: typeof notificationInclude;
}>;

function isNotificationRole(value: string | null | undefined): value is NotificationRole {
  return value === 'admin' || value === 'teacher' || value === 'school';
}

function isProtectedNotificationKey(templateKey: string | null | undefined): boolean {
  return templateKey !== null && templateKey !== undefined && protectedNotificationKeys.has(templateKey);
}

export async function notificationChannelAllowed(
  client: Db | Prisma.TransactionClient,
  input: {
    role: NotificationRole;
    channel: NotificationChannel;
    templateKey: string | null | undefined;
  },
): Promise<boolean> {
  if (isProtectedNotificationKey(input.templateKey)) {
    return true;
  }

  const templateKey = input.templateKey ?? '';
  const keys = templateKey === '' ? [''] : [templateKey, ''];
  const rows = await client.notification_channel_settings.findMany({
    where: {
      role: input.role,
      channel: input.channel,
      template_key: { in: keys },
    },
    select: { template_key: true, is_enabled: true },
  });
  const specific = rows.find((row) => row.template_key === templateKey);
  const fallback = rows.find((row) => row.template_key === '');

  return specific?.is_enabled ?? fallback?.is_enabled ?? true;
}

type ChannelSettingRow = {
  role: string;
  template_key: string;
  channel: string;
  is_enabled: boolean;
  updated_at: Date;
};

function serializeChannels(
  role: NotificationRole,
  templateKey: string,
  isProtected: boolean,
  rows: ChannelSettingRow[],
  templateAvailability: TemplateAvailability,
): NotificationChannelSetting[] {
  return channelOrder.map((channel) => {
    const exact = rows.find(
      (item) =>
        item.role === role && item.template_key === templateKey && item.channel === channel,
    );
    const fallback = rows.find(
      (item) => item.role === role && item.template_key === '' && item.channel === channel,
    );
    const row = exact ?? fallback;

    if (row === undefined) {
      throw new Error(`Notification channel setting missing for ${role}/${channel}.`);
    }

    const availabilityKey = `${templateKey}:${channel}`;
    const isAvailable =
      templateKey === '' || templateAvailability.available.has(availabilityKey);
    const isTemplateApproved =
      templateKey !== '' && templateAvailability.approved.has(availabilityKey);

    return {
      channel,
      is_available: isAvailable,
      is_template_approved: isTemplateApproved,
      is_enabled: isProtected ? true : !isAvailable ? false : row.is_enabled,
      updated_at: row.updated_at.toISOString(),
    };
  });
}

type TemplateAvailability = {
  available: Set<string>;
  approved: Set<string>;
};

function serializeRoleSetting(
  role: NotificationRole,
  rows: ChannelSettingRow[],
  templateAvailability: TemplateAvailability,
): NotificationRoleSetting {
  const channels = serializeChannels(role, '', false, rows, templateAvailability);
  const types: NotificationTypeSetting[] = notificationTypeCatalog
    .filter((entry) => (entry.roles as readonly NotificationRole[]).includes(role))
    .map((entry) => ({
      template_key: entry.key,
      is_protected: entry.is_protected,
      channels: serializeChannels(
        role,
        entry.key,
        entry.is_protected,
        rows,
        templateAvailability,
      ),
    }));

  return { role, channels, types };
}

async function templateAvailability(): Promise<TemplateAvailability> {
  const templates = await getDb().notification_templates.findMany({
    select: {
      key: true,
      channel: true,
      subject: true,
      body: true,
      is_active: true,
      approval_status: true,
    },
  });
  const activeTemplates = templates.filter(
    (template) =>
      template.is_active !== false &&
      template.body.trim().length > 0 &&
      (template.channel !== 'email' ||
        (template.subject !== null && template.subject.trim().length > 0)),
  );

  return {
    available: new Set(
      activeTemplates.map((template) => `${template.key}:${template.channel}`),
    ),
    approved: new Set(
      activeTemplates
        .filter(
          (template) =>
            template.approval_status === 'approved' ||
            template.approval_status === 'not_required',
        )
        .map((template) => `${template.key}:${template.channel}`),
    ),
  };
}

async function getNotificationRoleSetting(role: NotificationRole): Promise<NotificationRoleSetting> {
  const [rows, availability] = await Promise.all([
    getDb().notification_channel_settings.findMany({
      where: { role },
      select: {
        role: true,
        template_key: true,
        channel: true,
        is_enabled: true,
        updated_at: true,
      },
    }),
    templateAvailability(),
  ]);

  return serializeRoleSetting(role, rows, availability);
}

export async function getNotificationSettings(): Promise<NotificationSettingsResponse> {
  const [rows, availability] = await Promise.all([
    getDb().notification_channel_settings.findMany({
      select: {
        role: true,
        template_key: true,
        channel: true,
        is_enabled: true,
        updated_at: true,
      },
    }),
    templateAvailability(),
  ]);

  return {
    items: roleOrder.map((role) => serializeRoleSetting(role, rows, availability)),
  };
}

function validateTypeUpdates(
  role: NotificationRole,
  items: Extract<NotificationSettingsUpdateRequest, { items: unknown }>['items'],
  availableChannels: Set<string>,
): void {
  for (const item of items) {
    const definition = notificationTypeByKey.get(item.template_key);

    if (
      definition === undefined ||
      definition.is_protected ||
      !(definition.roles as readonly NotificationRole[]).includes(role)
    ) {
      throw ApiError.validation([
        {
          field: 'items',
          issue: `notification type ${item.template_key} cannot be configured for ${role}`,
        },
      ]);
    }

    for (const channel of item.channels) {
      if (
        channel.is_enabled &&
        !availableChannels.has(`${item.template_key}:${channel.channel}`)
      ) {
        throw ApiError.validation([
          {
            field: 'items',
            issue: `notification channel ${channel.channel} is not configured for ${item.template_key}`,
          },
        ]);
      }
    }
  }
}

export async function updateNotificationSettings(
  role: NotificationRole,
  input: NotificationSettingsUpdateRequest,
): Promise<NotificationRoleSetting> {
  const now = new Date();

  if ('items' in input) {
    const availability = await templateAvailability();

    validateTypeUpdates(role, input.items, availability.available);

    await getDb().$transaction(async (tx) =>
      Promise.all(
        input.items.flatMap((item) =>
          item.channels.map((setting) =>
            tx.notification_channel_settings.upsert({
              where: {
                role_template_key_channel: {
                  role,
                  template_key: item.template_key,
                  channel: setting.channel,
                },
              },
              create: {
                role,
                template_key: item.template_key,
                channel: setting.channel,
                is_enabled: setting.is_enabled,
                updated_at: now,
              },
              update: {
                is_enabled: setting.is_enabled,
                updated_at: now,
              },
            }),
          ),
        ),
      ),
    );

    return getNotificationRoleSetting(role);
  }

  await getDb().$transaction(async (tx) =>
    Promise.all(
      input.channels.map((setting) =>
        tx.notification_channel_settings.updateMany({
          where: { role, channel: setting.channel },
          data: { is_enabled: setting.is_enabled, updated_at: now },
        }),
      ),
    ),
  );

  return getNotificationRoleSetting(role);
}

type EmailSettingsByRoleAndKey = Map<string, boolean>;

async function emailSettingsByRoleAndKey(): Promise<EmailSettingsByRoleAndKey> {
  const rows = await getDb().notification_channel_settings.findMany({
    where: { channel: 'email' },
    select: { role: true, template_key: true, is_enabled: true },
  });

  return new Map(
    rows.map((row) => [`${row.role}:${row.template_key}`, row.is_enabled]),
  );
}

function emailEnabledFor(
  settings: EmailSettingsByRoleAndKey,
  role: NotificationRole,
  templateKey: string,
): boolean {
  return (
    settings.get(`${role}:${templateKey}`) ??
    settings.get(`${role}:`) ??
    true
  );
}

function canRetryNotification(
  row: AdminNotificationRow,
  emailSettings: EmailSettingsByRoleAndKey,
): boolean {
  if (row.channel !== 'email' || (row.status !== 'failed' && row.status !== 'cancelled')) {
    return false;
  }

  const template = row.notification_templates;

  if (
    template === null ||
    template.is_active === false ||
    template.subject === null ||
    template.subject.trim().length === 0 ||
    template.body.trim().length === 0
  ) {
    return false;
  }

  const role = row.users?.role;

  if (!isNotificationRole(role)) {
    return false;
  }

  if (isProtectedNotificationKey(row.template_key)) {
    return true;
  }

  return emailEnabledFor(emailSettings, role, row.template_key ?? '');
}

function serializeAdminNotification(
  row: AdminNotificationRow,
  emailSettings: EmailSettingsByRoleAndKey,
): AdminNotification {
  const role = isNotificationRole(row.users?.role) ? row.users.role : null;

  return {
    id: row.id,
    user_id: row.user_id,
    role,
    template_key: row.template_key,
    channel: row.channel as NotificationChannel,
    status: (row.status ?? 'pending') as NotificationStatus,
    attempts: row.attempts ?? 0,
    error_message: row.error_message,
    created_at: (row.created_at ?? new Date(0)).toISOString(),
    sent_at: row.sent_at?.toISOString() ?? null,
    can_retry: canRetryNotification(row, emailSettings),
  };
}

type NotificationTemplateRow = {
  id: string;
  key: string;
  channel: string;
  subject: string | null;
  body: string;
  is_active: boolean | null;
  provider: string;
  provider_ref: string | null;
  approval_status: string;
  rejection_reason: string | null;
  reviewed_at: Date | null;
};

const templateProviderDefaults: Record<NotificationChannel, NotificationTemplateProvider> = {
  whatsapp: 'meta',
  email: 'resend',
  in_app: 'internal',
};

function serializeAdminNotificationTemplate(
  row: NotificationTemplateRow,
): AdminNotificationTemplate {
  return {
    id: row.id,
    key: row.key,
    channel: row.channel as NotificationChannel,
    subject: row.subject,
    body: row.body,
    is_active: row.is_active ?? true,
    provider: row.provider as NotificationTemplateProvider,
    provider_ref: row.provider_ref,
    approval_status: row.approval_status as NotificationApprovalStatus,
    rejection_reason: row.rejection_reason,
    reviewed_at: row.reviewed_at?.toISOString() ?? null,
  };
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

function validateTemplateContent(
  channel: NotificationChannel,
  subject: string | null,
  body: string,
): void {
  if (body.trim() === '') {
    throw ApiError.validation([{ field: 'body', issue: 'must not be empty' }]);
  }

  if (channel === 'email') {
    if (subject === null || subject.trim() === '') {
      throw ApiError.validation([{ field: 'subject', issue: 'is required for email templates' }]);
    }
  } else if (subject !== null) {
    throw ApiError.validation([
      { field: 'subject', issue: 'must be null for WhatsApp and in-app templates' },
    ]);
  }
}

function validateTemplateApproval(
  channel: NotificationChannel,
  approvalStatus: NotificationApprovalStatus,
  rejectionReason: string | null,
): void {
  if (channel === 'whatsapp' && approvalStatus === 'not_required') {
    throw ApiError.validation([
      { field: 'approval_status', issue: 'is not allowed for WhatsApp templates' },
    ]);
  }

  if (channel !== 'whatsapp' && approvalStatus !== 'not_required') {
    throw ApiError.validation([
      { field: 'approval_status', issue: 'must be not_required for email and in-app templates' },
    ]);
  }

  if (approvalStatus === 'rejected' && (rejectionReason === null || rejectionReason.trim() === '')) {
    throw ApiError.validation([
      { field: 'rejection_reason', issue: 'is required when approval status is rejected' },
    ]);
  }
}

export async function createAdminNotificationTemplate(
  input: AdminNotificationTemplateCreateRequest,
): Promise<AdminNotificationTemplate> {
  if (!notificationTypeByKey.has(input.key)) {
    throw ApiError.validation([
      { field: 'key', issue: 'must be a supported notification type key' },
    ]);
  }

  const channel = input.channel;
  const subject = channel === 'email' ? (input.subject ?? null) : null;
  const body = input.body;
  const approvalStatus =
    input.approval_status ?? (channel === 'whatsapp' ? 'draft' : 'not_required');
  const rejectionReason =
    approvalStatus === 'rejected' ? (input.rejection_reason?.trim() || null) : null;
  const providerRef = input.provider_ref?.trim() || null;

  validateTemplateContent(channel, subject, body);
  validateTemplateApproval(channel, approvalStatus, rejectionReason);

  try {
    const created = await getDb().notification_templates.create({
      data: {
        key: input.key,
        channel,
        subject,
        body,
        is_active: true,
        provider: input.provider ?? templateProviderDefaults[channel],
        provider_ref: providerRef,
        approval_status: approvalStatus,
        rejection_reason: rejectionReason,
        reviewed_at: approvalStatus === 'approved' ? new Date() : null,
      },
    });

    return serializeAdminNotificationTemplate(created);
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new ApiError(
        'ALREADY_EXISTS',
        'A notification template already exists for this key and channel.',
      );
    }
    throw error;
  }
}

export async function updateAdminNotificationTemplate(
  id: string,
  input: AdminNotificationTemplateUpdateRequest,
): Promise<AdminNotificationTemplate> {
  const db = getDb();
  const existing = await db.notification_templates.findUnique({ where: { id } });

  if (existing === null) {
    throw ApiError.notFound('Notification template not found.');
  }

  const channel = existing.channel as NotificationChannel;
  const approvalStatus = input.approval_status ?? (existing.approval_status as NotificationApprovalStatus);
  const rejectionReason =
    approvalStatus === 'rejected'
      ? input.rejection_reason !== undefined
        ? input.rejection_reason?.trim() || null
        : existing.rejection_reason
      : null;
  const providerRef =
    input.provider_ref !== undefined
      ? input.provider_ref?.trim() || null
      : existing.provider_ref;
  let subject = existing.subject;

  if (input.subject !== undefined) {
    subject = input.subject;
  }

  const body = input.body ?? existing.body;
  const reviewedAt =
    approvalStatus === 'approved' ? (existing.reviewed_at ?? new Date()) : existing.reviewed_at;

  validateTemplateContent(channel, subject, body);
  validateTemplateApproval(channel, approvalStatus, rejectionReason);

  try {
    const updated = await db.notification_templates.update({
      where: { id },
      data: {
        subject,
        body,
        is_active: input.is_active ?? existing.is_active ?? true,
        provider: input.provider ?? existing.provider,
        provider_ref: providerRef,
        approval_status: approvalStatus,
        rejection_reason: rejectionReason,
        reviewed_at: reviewedAt,
      },
    });

    return serializeAdminNotificationTemplate(updated);
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      throw new ApiError(
        'ALREADY_EXISTS',
        'A notification template already exists for this key and channel.',
      );
    }

    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025') {
      throw ApiError.notFound('Notification template not found.');
    }

    throw error;
  }
}

export async function listAdminNotificationTemplates(
  query: AdminNotificationTemplateListQuery,
): Promise<AdminNotificationTemplateListResponse> {
  const db = getDb();
  const where: Prisma.notification_templatesWhereInput = {};

  if (query.key !== undefined) {
    where.key = query.key;
  }

  if (query.channel !== undefined) {
    where.channel = query.channel;
  }

  if (query.approval_status !== undefined) {
    where.approval_status = query.approval_status;
  }

  const [total, rows] = await Promise.all([
    db.notification_templates.count({ where }),
    db.notification_templates.findMany({
      where,
      orderBy: [{ key: 'asc' }, { channel: 'asc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(serializeAdminNotificationTemplate),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function listAdminNotifications(
  query: AdminNotificationListQuery,
): Promise<AdminNotificationListResponse> {
  const db = getDb();
  const where: Prisma.notification_logsWhereInput = {};

  if (query.status !== undefined) {
    where.status = query.status;
  }

  if (query.channel !== undefined) {
    where.channel = query.channel;
  }

  if (query.template_key !== undefined) {
    where.template_key = query.template_key;
  }

  if (query.role !== undefined) {
    where.users = { is: { role: query.role } };
  }

  const [total, rows, emailSettings] = await Promise.all([
    db.notification_logs.count({ where }),
    db.notification_logs.findMany({
      where,
      include: notificationInclude,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    emailSettingsByRoleAndKey(),
  ]);

  return {
    items: rows.map((row) => serializeAdminNotification(row, emailSettings)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function retryAdminNotification(id: string): Promise<AdminNotification> {
  const db = getDb();
  const existing = await db.notification_logs.findUnique({
    where: { id },
    include: notificationInclude,
  });

  if (existing === null) {
    throw ApiError.notFound('Notification not found.');
  }

  const emailSettings = await emailSettingsByRoleAndKey();

  if (!canRetryNotification(existing, emailSettings)) {
    throw new ApiError('NOTIFICATION_NOT_RETRYABLE', 'This notification cannot be retried.');
  }

  const result = await db.notification_logs.updateMany({
    where: {
      id,
      channel: 'email',
      status: { in: ['failed', 'cancelled'] },
    },
    data: {
      status: 'pending',
      attempts: 0,
      error_message: null,
      provider_ref: null,
      sent_at: null,
      locked_until: null,
    },
  });

  if (result.count !== 1) {
    throw new ApiError('NOTIFICATION_NOT_RETRYABLE', 'This notification cannot be retried.');
  }

  const updated = await db.notification_logs.findUniqueOrThrow({
    where: { id },
    include: notificationInclude,
  });

  return serializeAdminNotification(updated, emailSettings);
}
