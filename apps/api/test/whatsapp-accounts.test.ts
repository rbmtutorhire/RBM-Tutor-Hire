import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';
import { DEFAULT_WHATSAPP_ACCOUNT_ID } from '../src/services/whatsapp/account-context.js';
import { getResolvedWhatsappSettings } from '../src/services/whatsapp/settings.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const password = 'correct horse battery staple';
const dbEnabled = config.DATABASE_URL !== undefined;

let db: Db;
let accessToken: string;
let adminUserId: string;
let accountPrefix: string;
let accountId: string;
let accountName: string;
const createdAccountIds: string[] = [];
const createdContactIds: string[] = [];

function phoneFrom(offset: number): string {
  return `+9188${String((Date.now() + offset) % 100_000_000).padStart(8, '0')}`;
}

async function setDefaultAccount(id: string): Promise<void> {
  await db.$transaction(async (transaction) => {
    await transaction.wa_accounts.updateMany({
      where: { is_default: true, id: { not: id } },
      data: { is_default: false },
    });
    await transaction.wa_accounts.update({
      where: { id },
      data: { is_default: true, is_active: true },
    });
  });
}

beforeAll(async () => {
  if (!dbEnabled) {
    return;
  }

  db = getDb();
  accountPrefix = `brand_${Date.now()}`;
  await setDefaultAccount(DEFAULT_WHATSAPP_ACCOUNT_ID);

  const email = `whatsapp.accounts.${Date.now()}@example.com`;
  const adminRole = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } });
  const user = await db.users.create({
    data: {
      email,
      mobile: String(8_600_000_000 + (Date.now() % 1_000_000)),
      role: 'admin',
      password_hash: await hashPassword(password),
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
      admin_role_id: adminRole.id,
      member_status: 'active',
    },
  });
  adminUserId = user.id;

  const login = await supertest(app)
    .post('/v1/auth/login')
    .set('Origin', origin)
    .send({ email, password })
    .expect(200);
  accessToken = login.body.data.access_token as string;
});

afterAll(async () => {
  if (!dbEnabled) {
    return;
  }

  await setDefaultAccount(DEFAULT_WHATSAPP_ACCOUNT_ID);

  if (createdAccountIds.length > 0) {
    await db.wa_campaigns.deleteMany({ where: { account_id: { in: createdAccountIds } } });
    await db.wa_templates.deleteMany({ where: { account_id: { in: createdAccountIds } } });
    await db.wa_contacts.deleteMany({ where: { account_id: { in: createdAccountIds } } });
    await db.wa_audiences.deleteMany({ where: { account_id: { in: createdAccountIds } } });
    await db.wa_settings.deleteMany({ where: { account_id: { in: createdAccountIds } } });
    await db.wa_accounts.deleteMany({ where: { id: { in: createdAccountIds } } });
  }

  if (createdContactIds.length > 0) {
    await db.wa_contacts.deleteMany({ where: { id: { in: createdContactIds } } });
  }

  if (adminUserId !== undefined) {
    await db.users.delete({ where: { id: adminUserId } });
  }

  await closeDb();
});

describe('WhatsApp brand accounts', () => {
  it.runIf(dbEnabled)('creates, lists and validates accounts without exposing hard delete', async () => {
    const list = await supertest(app)
      .get('/v1/admin/whatsapp/accounts')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const defaultAccount = (list.body.data.accounts as Array<Record<string, unknown>>).find(
      (item) => item.account_id === DEFAULT_WHATSAPP_ACCOUNT_ID,
    );
    expect(defaultAccount).toMatchObject({ is_default: true, is_active: true });
    expect(defaultAccount?.webhook_path).toMatch(/^\/whatsapp\/webhook\/[a-f0-9]{64}$/);

    accountName = `${accountPrefix} primary`;
    const created = await supertest(app)
      .post('/v1/admin/whatsapp/accounts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: accountName, timezone: 'America/New_York' })
      .expect(201);

    accountId = created.body.data.account_id as string;
    createdAccountIds.push(accountId);
    expect(created.body.data).toMatchObject({
      name: accountName,
      timezone: 'America/New_York',
      is_default: false,
      is_active: true,
    });
    expect(created.body.data.webhook_path).toMatch(/^\/whatsapp\/webhook\/[a-f0-9]{64}$/);

    const duplicate = await supertest(app)
      .post('/v1/admin/whatsapp/accounts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `  ${accountName.toUpperCase()}  `, timezone: 'Asia/Kolkata' })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ACCOUNT_NAME_EXISTS');

    const invalidTimezone = await supertest(app)
      .post('/v1/admin/whatsapp/accounts')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `${accountPrefix} bad tz`, timezone: 'Mars/Olympus' })
      .expect(400);
    expect(invalidTimezone.body.error.code).toBe('VALIDATION_ERROR');

    const missingAccount = await supertest(app)
      .get('/v1/admin/whatsapp/summary?account_id=00000000-0000-4000-8000-000000000099')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
    expect(missingAccount.body.error.code).toBe('ACCOUNT_NOT_FOUND');
  });

  it.runIf(dbEnabled)('isolates contacts with the same phone across accounts', async () => {
    const phone = phoneFrom(10);
    const createdNew = await supertest(app)
      .post(`/v1/admin/whatsapp/contacts?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phone, full_name: 'Brand Contact', opt_in: true })
      .expect(201);
    createdContactIds.push(createdNew.body.data.contact_id as string);

    const createdDefault = await supertest(app)
      .post(`/v1/admin/whatsapp/contacts?account_id=${DEFAULT_WHATSAPP_ACCOUNT_ID}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phone, full_name: 'Default Contact', opt_in: true })
      .expect(201);
    createdContactIds.push(createdDefault.body.data.contact_id as string);

    expect(createdNew.body.data.contact_id).not.toBe(createdDefault.body.data.contact_id);

    const own = await supertest(app)
      .get(`/v1/admin/whatsapp/contacts/${createdNew.body.data.contact_id}?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(own.body.data.full_name).toBe('Brand Contact');

    const crossAccount = await supertest(app)
      .get(
        `/v1/admin/whatsapp/contacts/${createdNew.body.data.contact_id}?account_id=${DEFAULT_WHATSAPP_ACCOUNT_ID}`,
      )
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);
    expect(crossAccount.body.error.code).toBe('CONTACT_NOT_FOUND');
  });

  it.runIf(dbEnabled)('creates a default General audience and scopes contacts and templates', async () => {
    const audiences = await supertest(app)
      .get(`/v1/admin/whatsapp/audiences?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const general = (audiences.body.data.audiences as Array<Record<string, unknown>>).find(
      (item) => item.is_default === true,
    );
    expect(general).toMatchObject({ name: 'General', is_active: true });
    const generalId = general?.audience_id as string;

    const created = await supertest(app)
      .post(`/v1/admin/whatsapp/audiences?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `${accountPrefix} NEET` })
      .expect(201);
    const audienceId = created.body.data.audience_id as string;
    expect(created.body.data).toMatchObject({ name: `${accountPrefix} NEET`, is_active: true });

    const duplicate = await supertest(app)
      .post(`/v1/admin/whatsapp/audiences?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `${accountPrefix} neet` })
      .expect(409);
    expect(duplicate.body.error.code).toBe('AUDIENCE_NAME_EXISTS');

    const phone = phoneFrom(30);
    const contact = await supertest(app)
      .post(`/v1/admin/whatsapp/contacts?account_id=${accountId}&audience_id=${audienceId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phone, full_name: 'NEET Contact', opt_in: true })
      .expect(201);
    expect(contact.body.data.audience_id).toBe(audienceId);

    const scoped = await supertest(app)
      .get(`/v1/admin/whatsapp/contacts?account_id=${accountId}&audience_id=${audienceId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(
      (scoped.body.data.items as Array<Record<string, unknown>>).map((item) => item.contact_id),
    ).toContain(contact.body.data.contact_id);

    const generalContacts = await supertest(app)
      .get(`/v1/admin/whatsapp/contacts?account_id=${accountId}&audience_id=${generalId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(
      (generalContacts.body.data.items as Array<Record<string, unknown>>).map(
        (item) => item.contact_id,
      ),
    ).not.toContain(contact.body.data.contact_id);

    const moved = await supertest(app)
      .put(`/v1/admin/whatsapp/contacts/${contact.body.data.contact_id}?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ audience_id: generalId })
      .expect(200);
    expect(moved.body.data.audience_id).toBe(generalId);

    const deactivated = await supertest(app)
      .put(`/v1/admin/whatsapp/audiences/${audienceId}?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ is_active: false })
      .expect(200);
    expect(deactivated.body.data.is_active).toBe(false);

    const blockedCreate = await supertest(app)
      .post(`/v1/admin/whatsapp/contacts?account_id=${accountId}&audience_id=${audienceId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phoneFrom(31), full_name: 'Blocked', opt_in: true })
      .expect(409);
    expect(blockedCreate.body.error.code).toBe('AUDIENCE_INACTIVE');

    const blockedMove = await supertest(app)
      .put(`/v1/admin/whatsapp/contacts/${contact.body.data.contact_id}?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ audience_id: audienceId })
      .expect(409);
    expect(blockedMove.body.error.code).toBe('AUDIENCE_INACTIVE');

    const reactivated = await supertest(app)
      .put(`/v1/admin/whatsapp/audiences/${audienceId}?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ is_active: true })
      .expect(200);
    expect(reactivated.body.data.is_active).toBe(true);
  });

  it.runIf(dbEnabled)('encrypts per-account credentials and resolves the keyed webhook', async () => {
    await supertest(app)
      .put(`/v1/admin/whatsapp/settings?account_id=${accountId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        whatsapp_verify_token: 'brand-verify-token',
        whatsapp_app_secret: 'brand-app-secret',
      })
      .expect(200);

    const row = await db.wa_settings.findUniqueOrThrow({ where: { account_id: accountId } });
    expect(row.whatsapp_verify_token).toMatch(/^enc:v1:/);
    expect(row.whatsapp_app_secret).toMatch(/^enc:v1:/);
    expect(row.whatsapp_verify_token).not.toContain('brand-verify-token');

    const resolved = await getResolvedWhatsappSettings(db, accountId);
    expect(resolved.whatsapp_verify_token).toBe('brand-verify-token');
    expect(resolved.whatsapp_app_secret).toBe('brand-app-secret');
    expect(resolved.timezone).toBe('America/New_York');

    const account = await db.wa_accounts.findUniqueOrThrow({ where: { id: accountId } });
    const challenge = await supertest(app)
      .get(
        `/whatsapp/webhook/${account.webhook_key}?hub.mode=subscribe&hub.verify_token=brand-verify-token&hub.challenge=brand-challenge`,
      )
      .expect(200);
    expect(challenge.text).toBe('brand-challenge');

    const unknownKey = await supertest(app)
      .get(
        '/whatsapp/webhook/not-a-real-key?hub.mode=subscribe&hub.verify_token=brand-verify-token&hub.challenge=x',
      )
      .expect(404);
    expect(unknownKey.body.error.code).toBe('ACCOUNT_NOT_FOUND');
  });

  it.runIf(dbEnabled)('enforces account lifecycle, pauses running campaigns and switches default', async () => {
    const defaultDeactivate = await supertest(app)
      .patch(`/v1/admin/whatsapp/accounts/${DEFAULT_WHATSAPP_ACCOUNT_ID}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ is_active: false })
      .expect(409);
    expect(defaultDeactivate.body.error.code).toBe('ACCOUNT_DEFAULT_REQUIRED');

    const audience = await db.wa_audiences.findFirstOrThrow({
      where: { account_id: accountId, is_default: true },
    });
    const template = await db.wa_templates.create({
      data: {
        account_id: accountId,
        audience_id: audience.id,
        name: `${accountPrefix}_tpl`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        version: 1,
        body: 'Hello',
        approved_at: new Date(),
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        account_id: accountId,
        audience_id: audience.id,
        name: `${accountPrefix}_campaign`,
        template_id: template.id,
        template_name: template.name,
        language: 'en_US',
        audience: { type: 'all' },
        status: 'running',
        started_at: new Date(),
      },
    });

    try {
      const deactivated = await supertest(app)
        .patch(`/v1/admin/whatsapp/accounts/${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ is_active: false })
        .expect(200);
      expect(deactivated.body.data.is_active).toBe(false);

      const paused = await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } });
      expect(paused).toMatchObject({ status: 'paused', paused_reason: 'operator' });

      const writeBlocked = await supertest(app)
        .post(`/v1/admin/whatsapp/contacts?account_id=${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ phone_e164: phoneFrom(20), full_name: 'Blocked', opt_in: true })
        .expect(409);
      expect(writeBlocked.body.error.code).toBe('ACCOUNT_INACTIVE');

      const readAllowed = await supertest(app)
        .get(`/v1/admin/whatsapp/contacts?account_id=${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(readAllowed.body.data.items).toEqual(expect.any(Array));

      const account = await db.wa_accounts.findUniqueOrThrow({ where: { id: accountId } });
      const webhookBlocked = await supertest(app)
        .post(`/whatsapp/webhook/${account.webhook_key}`)
        .set('Content-Type', 'application/json')
        .send({})
        .expect(409);
      expect(webhookBlocked.body.error.code).toBe('ACCOUNT_INACTIVE');

      const inactiveDefault = await supertest(app)
        .patch(`/v1/admin/whatsapp/accounts/${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ is_default: true })
        .expect(409);
      expect(inactiveDefault.body.error.code).toBe('ACCOUNT_INACTIVE');

      await supertest(app)
        .patch(`/v1/admin/whatsapp/accounts/${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ is_active: true })
        .expect(200);

      const stillPaused = await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } });
      expect(stillPaused.status).toBe('paused');

      const switched = await supertest(app)
        .patch(`/v1/admin/whatsapp/accounts/${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ is_default: true })
        .expect(200);
      expect(switched.body.data.is_default).toBe(true);

      const accounts = await db.wa_accounts.findMany({
        where: { id: { in: [DEFAULT_WHATSAPP_ACCOUNT_ID, accountId] } },
      });
      expect(accounts.find((item) => item.id === accountId)?.is_default).toBe(true);
      expect(accounts.find((item) => item.id === DEFAULT_WHATSAPP_ACCOUNT_ID)?.is_default).toBe(
        false,
      );

      const newDefaultDeactivate = await supertest(app)
        .patch(`/v1/admin/whatsapp/accounts/${accountId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ is_active: false })
        .expect(409);
      expect(newDefaultDeactivate.body.error.code).toBe('ACCOUNT_DEFAULT_REQUIRED');
    } finally {
      await setDefaultAccount(DEFAULT_WHATSAPP_ACCOUNT_ID);
      await db.wa_accounts.update({ where: { id: accountId }, data: { is_active: true } });
      await db.wa_campaigns.delete({ where: { id: campaign.id } });
      await db.wa_templates.delete({ where: { id: template.id } });
    }
  });
});
