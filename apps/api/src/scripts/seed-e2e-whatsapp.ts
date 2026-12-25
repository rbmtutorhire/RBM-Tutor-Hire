import { hashPassword } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';
import { DEFAULT_WHATSAPP_ACCOUNT_ID } from '../services/whatsapp/account-context.js';

const email = 'e2e-whatsapp@example.com';
const adminRoleId = '00000000-0000-4000-8000-000000000002';
const password = 'E2ePassword123!';
const phone = '+919900009999';
const closedPhone = '+919900009998';
const plainTemplateName = 'e2e_inbox_plain';
const dynamicTemplateName = 'e2e_inbox_dynamic_url';
const campaignPreviewTemplateName = 'e2e_campaign_preview';
const unassignedTemplateName = 'e2e_unassigned_template';
const scopedAudienceName = 'E2E NEET';
const scopedPhone = '+919900009997';
const unassignedPhone = '+919900009996';
const retryReadyCampaignName = 'E2E Retry Ready';
const retryExhaustedCampaignName = 'E2E Retry Exhausted';

async function main(): Promise<void> {
  const db = getDb();
  const accountId = DEFAULT_WHATSAPP_ACCOUNT_ID;
  const audience =
    (await db.wa_audiences.findFirst({
      where: { account_id: accountId, is_default: true },
    })) ??
    (await db.wa_audiences.create({
      data: { account_id: accountId, name: 'General', is_default: true },
    }));
  const audienceId = audience.id;
  const existingScopedAudience = await db.wa_audiences.findFirst({
    where: { account_id: accountId, name: scopedAudienceName },
  });
  const scopedAudience =
    existingScopedAudience === null
      ? await db.wa_audiences.create({
          data: { account_id: accountId, name: scopedAudienceName, is_active: true },
        })
      : await db.wa_audiences.update({
          where: { id: existingScopedAudience.id },
          data: { is_active: true, is_default: false },
        });
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [
        { scope: 'auth.login.ip' },
        { scope: 'auth.login.email', key: email },
      ],
    },
  });

  const existingUser = await db.users.findFirst({ where: { email } });
  const user =
    existingUser === null
      ? await db.users.create({
          data: {
            full_name: 'E2E WhatsApp Admin',
            email,
            mobile: '9000000099',
            role: 'admin',
            admin_role_id: adminRoleId,
            member_status: 'active',
            must_change_password: false,
            revoked_at: null,
            password_hash: passwordHash,
            email_verified_at: now,
            whatsapp_verified: true,
            account_status: 'active',
            is_active: true,
          },
        })
      : await db.users.update({
          where: { id: existingUser.id },
          data: {
            full_name: 'E2E WhatsApp Admin',
            mobile: '9000000099',
            role: 'admin',
            admin_role_id: adminRoleId,
            member_status: 'active',
            must_change_password: false,
            revoked_at: null,
            password_hash: passwordHash,
            email_verified_at: now,
            whatsapp_verified: true,
            account_status: 'active',
            is_active: true,
            failed_login_attempts: 0,
            locked_until: null,
          },
        });

  async function removeContact(phoneNumber: string): Promise<void> {
    const existing = await db.wa_contacts.findFirst({
      where: { account_id: accountId, phone_e164: phoneNumber },
    });

    if (existing === null) {
      return;
    }

    const conversations = await db.wa_conversations.findMany({
      where: { contact_id: existing.id },
      select: { id: true },
    });
    await db.wa_messages.deleteMany({
      where: { conversation_id: { in: conversations.map((conversation) => conversation.id) } },
    });
    await db.wa_conversations.deleteMany({ where: { contact_id: existing.id } });
    await db.wa_contacts.delete({ where: { id: existing.id } });
  }

  await db.wa_campaigns.deleteMany({
    where: { name: { in: [retryReadyCampaignName, retryExhaustedCampaignName] } },
  });
  await db.wa_templates.deleteMany({
    where: {
      name: {
        in: [
          plainTemplateName,
          dynamicTemplateName,
          campaignPreviewTemplateName,
          unassignedTemplateName,
        ],
      },
    },
  });
  await removeContact(phone);
  await removeContact(closedPhone);
  await removeContact(scopedPhone);
  await removeContact(unassignedPhone);

  const contact = await db.wa_contacts.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      phone_e164: phone,
      full_name: 'E2E WhatsApp Customer',
      email: 'e2e.customer@example.com',
      city: 'Bengaluru',
      tags: ['batch-2', 'fee-enquiry'],
      attributes: { course: 'NEET', source: 'website' },
      opt_in: true,
      opt_in_source: 'csv',
      last_interaction_at: now,
      last_inbound_at: now,
    },
  });
  const conversation = await db.wa_conversations.create({
    data: {
      account_id: accountId,
      contact_id: contact.id,
      phone_e164: phone,
      is_open: true,
      unread_count: 0,
      last_inbound_at: now,
      last_message_at: now,
      last_message_preview: 'Can you share the fee details?',
    },
  });

  const closedContact = await db.wa_contacts.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      phone_e164: closedPhone,
      full_name: 'E2E WhatsApp Closed',
      email: 'e2e.closed@example.com',
      city: 'Mumbai',
      tags: ['retry-test'],
      attributes: { cohort: '2026' },
      opt_in: false,
      last_interaction_at: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      last_inbound_at: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
    },
  });
  const closedConversation = await db.wa_conversations.create({
    data: {
      account_id: accountId,
      contact_id: closedContact.id,
      phone_e164: closedPhone,
      is_open: true,
      unread_count: 0,
      last_inbound_at: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      last_message_at: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      last_message_preview: 'Please send the fee details.',
    },
  });

  const scopedContact = await db.wa_contacts.create({
    data: {
      account_id: accountId,
      audience_id: scopedAudience.id,
      phone_e164: scopedPhone,
      full_name: 'E2E Audience Contact',
      email: 'e2e.audience@example.com',
      city: 'Pune',
      tags: ['neet'],
      attributes: { cohort: 'NEET' },
      opt_in: true,
      opt_in_source: 'csv',
      last_interaction_at: now,
      last_inbound_at: now,
    },
  });
  const scopedConversation = await db.wa_conversations.create({
    data: {
      account_id: accountId,
      contact_id: scopedContact.id,
      phone_e164: scopedPhone,
      is_open: true,
      unread_count: 0,
      last_inbound_at: now,
      last_message_at: now,
      last_message_preview: 'Is the NEET batch open?',
    },
  });

  const unassignedContact = await db.wa_contacts.create({
    data: {
      account_id: accountId,
      audience_id: null,
      phone_e164: unassignedPhone,
      full_name: 'E2E Unassigned Lead',
      email: 'e2e.unassigned@example.com',
      city: 'Chennai',
      tags: [],
      attributes: {},
      opt_in: false,
      last_interaction_at: now,
      last_inbound_at: now,
    },
  });
  const unassignedConversation = await db.wa_conversations.create({
    data: {
      account_id: accountId,
      contact_id: unassignedContact.id,
      phone_e164: unassignedPhone,
      is_open: true,
      unread_count: 0,
      last_inbound_at: now,
      last_message_at: now,
      last_message_preview: 'Which audience should this lead belong to?',
    },
  });

  await db.wa_messages.createMany({
    data: [
      {
        account_id: accountId,
        conversation_id: scopedConversation.id,
        direction: 'inbound',
        kind: 'text',
        body: 'Is the NEET batch open?',
        wamid: `wamid.e2e.${Date.now()}.scoped`,
        sent_at: now,
      },
      {
        account_id: accountId,
        conversation_id: unassignedConversation.id,
        direction: 'inbound',
        kind: 'text',
        body: 'Which audience should this lead belong to?',
        wamid: `wamid.e2e.${Date.now()}.unassigned`,
        sent_at: now,
      },
      {
        account_id: accountId,
        conversation_id: conversation.id,
        direction: 'inbound',
        kind: 'text',
        body: 'Can you share the fee details?',
        wamid: `wamid.e2e.${Date.now()}.in`,
        sent_at: new Date(now.getTime() - 5 * 60 * 1000),
      },
      {
        account_id: accountId,
        conversation_id: conversation.id,
        direction: 'outbound',
        kind: 'text',
        body: 'Yes, I am sending the current fee sheet now.',
        wamid: `wamid.e2e.${Date.now()}.out`,
        status: 'delivered',
        sent_by: 'admin',
        sent_at: new Date(now.getTime() - 3 * 60 * 1000),
      },
      {
        account_id: accountId,
        conversation_id: conversation.id,
        direction: 'note',
        kind: 'note',
        body: 'E2E seeded note for the internal panel.',
        sent_by: 'admin',
        sent_at: new Date(now.getTime() - 2 * 60 * 1000),
      },
      {
        account_id: accountId,
        conversation_id: conversation.id,
        direction: 'inbound',
        kind: 'image',
        media_id: `e2e-media-${Date.now()}`,
        mime_type: 'image/jpeg',
        file_name: 'receipt.jpg',
        download_status: 'failed',
        sent_at: new Date(now.getTime() - 60 * 1000),
      },
      {
        account_id: accountId,
        conversation_id: closedConversation.id,
        direction: 'inbound',
        kind: 'text',
        body: 'Please send the fee details.',
        wamid: `wamid.e2e.${Date.now()}.closed`,
        sent_at: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      },
    ],
  });

  const plainTemplate = await db.wa_templates.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      name: plainTemplateName,
      language: 'en_US',
      category: 'UTILITY',
      status: 'approved',
      approved_at: now,
      body: 'Your fee details are ready.',
      variable_count: 0,
      buttons: [],
    },
  });
  await db.wa_templates.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      name: dynamicTemplateName,
      language: 'en_US',
      category: 'UTILITY',
      status: 'approved',
      approved_at: now,
      body: 'Open your booking.',
      variable_count: 0,
      buttons: [
        {
          type: 'URL',
          text: 'Open',
          url: 'https://example.com/bookings/{{1}}',
          example: 'ABC123',
        },
      ],
    },
  });

  await db.wa_templates.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      name: campaignPreviewTemplateName,
      language: 'en_US',
      category: 'UTILITY',
      status: 'approved',
      approved_at: now,
      header: { type: 'text', text: 'Fee reminder' },
      body: 'Hello {{1}}, your {{2}} fee is ready.',
      footer: 'Reply STOP to opt out',
      variable_count: 2,
      buttons: [
        {
          type: 'URL',
          text: 'Open fee page',
          url: 'https://example.com/fees/{{1}}',
          example: 'FEE-42',
        },
        { type: 'QUICK_REPLY', text: 'Pay now' },
        { type: 'QUICK_REPLY', text: 'Talk to us' },
      ],
    },
  });

  await db.wa_templates.create({
    data: {
      account_id: accountId,
      audience_id: null,
      name: unassignedTemplateName,
      language: 'en_US',
      category: 'UTILITY',
      status: 'approved',
      approved_at: now,
      body: 'Your audience assignment is pending.',
      variable_count: 0,
      buttons: [],
    },
  });

  const retryReady = await db.wa_campaigns.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      name: retryReadyCampaignName,
      template_id: plainTemplate.id,
      template_name: plainTemplate.name,
      language: plainTemplate.language,
      audience: { type: 'all' },
      audience_total: 1,
      include_non_opt_in: true,
      non_opt_in_included: 1,
      status: 'paused',
      paused_reason: 'operator',
      paused_at: now,
      started_at: new Date(now.getTime() - 5 * 60 * 1000),
      retry_count: 0,
    },
  });
  const retryExhausted = await db.wa_campaigns.create({
    data: {
      account_id: accountId,
      audience_id: audienceId,
      name: retryExhaustedCampaignName,
      template_id: plainTemplate.id,
      template_name: plainTemplate.name,
      language: plainTemplate.language,
      audience: { type: 'all' },
      audience_total: 1,
      include_non_opt_in: true,
      non_opt_in_included: 1,
      status: 'paused',
      paused_reason: 'operator',
      paused_at: now,
      started_at: new Date(now.getTime() - 5 * 60 * 1000),
      retry_count: 1,
    },
  });

  await db.wa_campaign_recipients.createMany({
    data: [
      {
        account_id: accountId,
        campaign_id: retryReady.id,
        contact_id: closedContact.id,
        phone_e164: closedPhone,
        full_name: closedContact.full_name,
        status: 'failed',
        status_rank: 4,
        error_code: 'META_SEND_FAILED',
        error_message: 'E2E retry ready failure',
        attempts: 1,
        retry_count: 0,
        status_at: now,
      },
      {
        account_id: accountId,
        campaign_id: retryExhausted.id,
        contact_id: closedContact.id,
        phone_e164: closedPhone,
        full_name: closedContact.full_name,
        status: 'failed',
        status_rank: 4,
        error_code: 'META_SEND_FAILED',
        error_message: 'E2E retry exhausted failure',
        attempts: 2,
        retry_count: 1,
        status_at: now,
      },
    ],
  });

  process.stdout.write(
    `E2E WhatsApp admin ready: ${user.email} ${conversation.id} ${closedConversation.id} ${retryReady.id} ${retryExhausted.id}\n`,
  );
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'E2E WhatsApp seed failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
