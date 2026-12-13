import { hashPassword } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';

const email = 'e2e-whatsapp@example.com';
const password = 'E2ePassword123!';
const phone = '+919900009999';

async function main(): Promise<void> {
  const db = getDb();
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
            email,
            mobile: '9000000099',
            role: 'admin',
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
            mobile: '9000000099',
            role: 'admin',
            password_hash: passwordHash,
            email_verified_at: now,
            whatsapp_verified: true,
            account_status: 'active',
            is_active: true,
            failed_login_attempts: 0,
            locked_until: null,
          },
        });

  const existingContact = await db.wa_contacts.findUnique({ where: { phone_e164: phone } });

  if (existingContact !== null) {
    const conversations = await db.wa_conversations.findMany({
      where: { contact_id: existingContact.id },
      select: { id: true },
    });
    await db.wa_messages.deleteMany({
      where: { conversation_id: { in: conversations.map((conversation) => conversation.id) } },
    });
    await db.wa_conversations.deleteMany({ where: { contact_id: existingContact.id } });
    await db.wa_contacts.delete({ where: { id: existingContact.id } });
  }

  const contact = await db.wa_contacts.create({
    data: {
      phone_e164: phone,
      full_name: 'E2E WhatsApp Customer',
    },
  });
  const conversation = await db.wa_conversations.create({
    data: {
      contact_id: contact.id,
      phone_e164: phone,
      is_open: true,
      unread_count: 0,
      last_inbound_at: now,
      last_message_at: now,
      last_message_preview: 'Can you share the fee details?',
    },
  });

  await db.wa_messages.createMany({
    data: [
      {
        conversation_id: conversation.id,
        direction: 'inbound',
        kind: 'text',
        body: 'Can you share the fee details?',
        wamid: `wamid.e2e.${Date.now()}.in`,
        sent_at: new Date(now.getTime() - 5 * 60 * 1000),
      },
      {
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
        conversation_id: conversation.id,
        direction: 'note',
        kind: 'note',
        body: 'E2E seeded note for the internal panel.',
        sent_by: 'admin',
        sent_at: new Date(now.getTime() - 2 * 60 * 1000),
      },
      {
        conversation_id: conversation.id,
        direction: 'inbound',
        kind: 'image',
        media_id: `e2e-media-${Date.now()}`,
        mime_type: 'image/jpeg',
        file_name: 'receipt.jpg',
        download_status: 'failed',
        sent_at: new Date(now.getTime() - 60 * 1000),
      },
    ],
  });

  process.stdout.write(`E2E WhatsApp admin ready: ${user.email} ${conversation.id}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'E2E WhatsApp seed failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
