import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import pino from 'pino';
import supertest from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';
import { parseCsv } from '../src/lib/csv.js';
import { metaSignature } from '../src/lib/meta-signature.js';
import { normalizePhoneE164 } from '../src/lib/phone.js';
import { DEFAULT_WHATSAPP_ACCOUNT_ID } from '../src/services/whatsapp/account-context.js';
import {
  buildTemplateComponents,
  drainCampaigns,
  drainQueue,
} from '../src/services/whatsapp/broadcast.js';
import { actOnWhatsappCampaign } from '../src/services/whatsapp/campaigns.js';
import {
  createWhatsappConversationNote,
  markWhatsappConversationRead,
  retryWhatsappConversationMedia,
  sendWhatsappConversationMessage,
} from '../src/services/whatsapp/conversations.js';
import {
  activeWhatsappEventStreamCount,
  closeWhatsappEventStreams,
  publishWhatsappInboxEvent,
  registerWhatsappEventStream,
  resetWhatsappEventHub,
  subscribeWhatsappInboxEvents,
} from '../src/services/whatsapp/events.js';
import { GraphRequestError, type WhatsappSender } from '../src/services/whatsapp/graph.js';
import { fetchPendingInboundMedia } from '../src/services/whatsapp/media.js';
import { processMetaWebhook } from '../src/services/whatsapp/webhook.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const password = 'correct horse battery staple';

let db: Db;
let accessToken: string;
let adminUserId: string;
let existingPhone: string;
let newPhone: string;
let templatePrefix: string;
let campaignPrefix: string;
let defaultAudienceId: string;
const importedPhones = new Set<string>();
const registryTags = new Set<string>();
const dbEnabled = config.DATABASE_URL !== undefined;

function phoneFrom(offset: number): string {
  return `+9199${String((Date.now() + offset) % 100_000_000).padStart(8, '0')}`;
}

beforeAll(async () => {
  if (!dbEnabled) {
    return;
  }

  db = getDb();
  const generalAudience = await db.wa_audiences.findFirstOrThrow({
    where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, is_default: true },
  });
  defaultAudienceId = generalAudience.id;
  const email = `whatsapp.admin.${Date.now()}@example.com`;
  const adminRole = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } });
  const user = await db.users.create({
    data: {
      email,
      mobile: String(8_500_000_000 + (Date.now() % 1_000_000)),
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
  templatePrefix = `tpl_${Date.now()}`;
  campaignPrefix = `camp_${Date.now()}`;
  existingPhone = phoneFrom(1);
  newPhone = phoneFrom(2);
  importedPhones.add(existingPhone);
  importedPhones.add(newPhone);

  await db.wa_contacts.create({
    data: {
      audience_id: defaultAudienceId,
      phone_e164: existingPhone,
      full_name: 'Existing Contact',
    },
  });
});

afterAll(async () => {
  if (!dbEnabled) {
    return;
  }

  await db.wa_imports.deleteMany({ where: { file_name: 'contacts.csv' } });
  await db.wa_tags.deleteMany({ where: { tag: { in: [...registryTags] } } });
  await db.wa_contacts.deleteMany({
    where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [...importedPhones] } },
  });
  await db.wa_settings.deleteMany();
  await db.wa_campaigns.deleteMany({ where: { name: { startsWith: campaignPrefix } } });
  await db.wa_templates.deleteMany({ where: { name: { startsWith: templatePrefix } } });
  await db.users.delete({ where: { id: adminUserId } });
  await closeDb();
});

describe('WhatsApp CSV and phone helpers', () => {
  it('parses quotes, CRLF, BOM and ragged rows', () => {
    const parsed = parseCsv(
      '\uFEFFPhone,Name,City\r\n"98123",Asha,"Noida, UP"\r\n"98765",Ravi\r\n',
    );

    expect(parsed.headers).toEqual(['Phone', 'Name', 'City']);
    expect(parsed.rows).toEqual([
      ['98123', 'Asha', 'Noida, UP'],
      ['98765', 'Ravi', ''],
    ]);
  });

  it('normalises Indian local numbers and rejects invalid ones', () => {
    expect(normalizePhoneE164('098123 45678')).toBe('+919812345678');
    expect(normalizePhoneE164('+91 98123-45678')).toBe('+919812345678');
    expect(normalizePhoneE164('12345')).toBeNull();
    expect(normalizePhoneE164('abc')).toBeNull();
  });
});

describe('WhatsApp inbox event hub', () => {
  afterEach(() => {
    resetWhatsappEventHub();
  });

  it('delivers validated events and closes registered streams', () => {
    const received: Array<{ scope: string; conversation_id: string; type: string }> = [];
    const unsubscribe = subscribeWhatsappInboxEvents((event) => {
      received.push(event);
    });
    let closed = false;
    const unregister = registerWhatsappEventStream(() => {
      closed = true;
    });

    publishWhatsappInboxEvent({
      conversation_id: '00000000-0000-4000-8000-000000000002',
      scope: 'thread',
      occurred_at: new Date('2026-12-13T04:30:02Z'),
    });
    expect(activeWhatsappEventStreamCount()).toBe(1);

    closeWhatsappEventStreams();
    expect(closed).toBe(true);
    expect(activeWhatsappEventStreamCount()).toBe(0);

    unsubscribe();
    unregister();
    publishWhatsappInboxEvent({
      conversation_id: '00000000-0000-4000-8000-000000000002',
      scope: 'inbox',
    });

    expect(received).toEqual([
      {
        type: 'inbox.updated',
        account_id: DEFAULT_WHATSAPP_ACCOUNT_ID,
        conversation_id: '00000000-0000-4000-8000-000000000002',
        scope: 'thread',
        occurred_at: '2026-12-13T04:30:02.000Z',
      },
    ]);
  });
});

describe.runIf(dbEnabled)('WhatsApp settings and contacts API', () => {
  it('returns defaults and masks empty credentials', async () => {
    const response = await supertest(app)
      .get('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.send_rate_per_second).toBe(30);
    expect(response.body.data.sources.send_rate_per_second).toBe('default');
    expect(response.body.data.whatsapp_access_token).toEqual({
      configured: false,
      masked: null,
    });
  });

  it('saves settings and masks saved credentials', async () => {
    const response = await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        send_rate_per_second: 12,
        window_hours: 72,
        optout_words: [' STOP ', 'stop', 'unsubscribe'],
        whatsapp_access_token: 'token-abcd',
      })
      .expect(200);

    expect(response.body.data.send_rate_per_second).toBe(12);
    expect(response.body.data.sources.send_rate_per_second).toBe('settings');
    expect(response.body.data.optout_words).toEqual(['STOP', 'unsubscribe']);
    expect(response.body.data.whatsapp_access_token).toEqual({
      configured: true,
      masked: '.abcd',
    });
  });

  it('rejects an unknown acknowledgement template', async () => {
    const response = await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ optout_template_id: '00000000-0000-4000-8000-000000000000' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('previews and commits an import with partial results', async () => {
    const csv = [
      'Mobile,Name,Email,City,Company',
      `91${existingPhone.slice(3)},Existing Contact,,,`,
      `91${newPhone.slice(3)},New Contact,NEW@EXAMPLE.COM,Noida,Acme`,
      `91${newPhone.slice(3)},Duplicate Row,,,`,
      '12345,Bad Phone,,,',
      '9000000001,,,,',
    ].join('\n');
    const buffer = Buffer.from(csv, 'utf8');
    const mapping = JSON.stringify({
      phone: 'Mobile',
      full_name: 'Name',
      email: 'Email',
      city: 'City',
      company: 'Company',
    });

    const preview = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/import/preview')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .field('mapping', mapping)
      .attach('file', buffer, 'contacts.csv')
      .expect(200);

    expect(preview.body.data.importable).toBe(1);
    expect(preview.body.data.duplicates_in_file).toBe(1);
    expect(preview.body.data.duplicates_existing).toBe(1);
    expect(preview.body.data.invalid).toBe(2);
    expect(preview.body.data.missing_name).toBe(1);

    const commit = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/import')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .field('mapping', mapping)
      .field('opt_in', 'true')
      .field('tags', JSON.stringify(['VIP', ' vip ', 'Batch1']))
      .attach('file', buffer, 'contacts.csv')
      .expect(201);

    expect(commit.body.data.imported).toBe(1);
    expect(commit.body.data.skipped).toBe(2);
    expect(commit.body.data.invalid).toBe(2);
    expect(commit.body.data.tags).toEqual(['vip', 'batch1']);

    const list = await supertest(app)
      .get('/v1/admin/whatsapp/contacts')
      .query({ q: newPhone, page: 1, limit: 10 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].opt_in).toBe(true);
    expect(list.body.data.items[0].attributes.company).toBe('Acme');
    expect(list.body.data.items[0].email).toBe('new@example.com');
    expect(list.body.data.items[0].tags).toEqual(['vip', 'batch1']);

    const imports = await supertest(app)
      .get('/v1/admin/whatsapp/imports')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const savedImport = imports.body.data.items.find(
      (item: { import_id: string }) => item.import_id === commit.body.data.import_id,
    );
    expect(savedImport.tags).toEqual(['vip', 'batch1']);

    const tags = await supertest(app)
      .get('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(tags.body.data.tags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tag: 'vip', contact_count: expect.any(Number) }),
        expect.objectContaining({ tag: 'batch1', contact_count: 1 }),
      ]),
    );
  });

  it('creates reusable tags and manages registry-only tags', async () => {
    const suffix = String(Date.now()).slice(-6);
    const tag = `reusable-${suffix}`;
    const renamed = `renamed-${suffix}`;
    registryTags.add(tag);
    registryTags.add(renamed);

    const create = await supertest(app)
      .post('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tag: ` ${tag.toUpperCase()} ` })
      .expect(201);

    expect(create.body.data).toEqual({
      tag,
      contact_count: 0,
      archived_count: 0,
      color: null,
      description: null,
    });

    const duplicate = await supertest(app)
      .post('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tag })
      .expect(409);

    expect(duplicate.body.error.code).toBe('TAG_ALREADY_EXISTS');
    expect(duplicate.body.error.message).toBe(`Tag "${tag}" already exists.`);

    const afterCreate = await supertest(app)
      .get('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(afterCreate.body.data.tags).toContainEqual(
      expect.objectContaining({ tag, contact_count: 0 }),
    );

    const rename = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'rename', tag, new_tag: renamed })
      .expect(200);

    expect(rename.body.data).toEqual({
      action: 'rename',
      tag,
      new_tag: renamed,
      contacts_updated: 0,
      color: null,
      description: null,
    });

    const afterRename = await supertest(app)
      .get('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(afterRename.body.data.tags).toContainEqual(
      expect.objectContaining({ tag: renamed, contact_count: 0 }),
    );
    expect(afterRename.body.data.tags.some((item: { tag: string }) => item.tag === tag)).toBe(
      false,
    );

    const remove = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'delete', tag: renamed })
      .expect(200);

    expect(remove.body.data).toEqual({
      action: 'delete',
      tag: renamed,
      new_tag: null,
      contacts_updated: 0,
      color: null,
      description: null,
    });

    const missing = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'delete', tag: renamed })
      .expect(404);

    expect(missing.body.error.code).toBe('TAG_NOT_FOUND');
  });

  it('renames, merges and deletes tags across contacts', async () => {
    const suffix = String(Date.now()).slice(-6);
    const firstPhone = phoneFrom(3);
    const secondPhone = phoneFrom(4);
    const tagA = `alpha-${suffix}`;
    const tagB = `beta-${suffix}`;
    const tagC = `gamma-${suffix}`;
    const tagD = `delta-${suffix}`;
    registryTags.add(tagA);
    registryTags.add(tagB);
    registryTags.add(tagC);
    registryTags.add(tagD);

    importedPhones.add(firstPhone);
    importedPhones.add(secondPhone);

    await db.wa_contacts.createMany({
      data: [
        { audience_id: defaultAudienceId, phone_e164: firstPhone, tags: [tagA, tagB] },
        { audience_id: defaultAudienceId, phone_e164: secondPhone, tags: [tagB, tagC] },
      ],
    });

    const rename = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'rename', tag: tagA, new_tag: tagB })
      .expect(200);

    expect(rename.body.data).toEqual({
      action: 'rename',
      tag: tagA,
      new_tag: tagB,
      contacts_updated: 1,
      color: null,
      description: null,
    });

    const firstAfterRename = await db.wa_contacts.findFirstOrThrow({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone },
    });
    expect(firstAfterRename.tags).toEqual([tagB]);
    expect(await db.wa_tags.findFirst({ where: { tag: tagB } })).not.toBeNull();

    const merge = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'rename', tag: tagB, new_tag: tagD })
      .expect(200);

    expect(merge.body.data.contacts_updated).toBe(2);

    const [firstAfterMerge, secondAfterMerge] = await Promise.all([
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone } }),
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: secondPhone } }),
    ]);
    expect(firstAfterMerge.tags).toEqual([tagD]);
    expect(secondAfterMerge.tags).toEqual([tagD, tagC]);
    expect(await db.wa_tags.findFirst({ where: { tag: tagB } })).toBeNull();
    expect(await db.wa_tags.findFirst({ where: { tag: tagD } })).not.toBeNull();

    const blocked = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'delete', tag: tagD })
      .expect(409);

    expect(blocked.body.error).toEqual({
      code: 'TAG_IN_USE',
      message: `Tag "${tagD}" is used by 2 active contacts. Archive those contacts or rename the tag first.`,
    });

    const archive = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/archive')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'tag', tag: tagD, confirm_tag: tagD })
      .expect(200);

    expect(archive.body.data).toEqual({ archived: 2, skipped: 0 });

    const remove = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'delete', tag: tagD })
      .expect(200);

    expect(remove.body.data).toEqual({
      action: 'delete',
      tag: tagD,
      new_tag: null,
      contacts_updated: 2,
      color: null,
      description: null,
    });

    const [firstAfterDelete, secondAfterDelete] = await Promise.all([
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone } }),
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: secondPhone } }),
    ]);
    expect(firstAfterDelete.tags).toEqual([]);
    expect(secondAfterDelete.tags).toEqual([tagC]);
    expect(await db.wa_tags.findFirst({ where: { tag: tagD } })).toBeNull();

    const missing = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'delete', tag: tagD })
      .expect(404);

    expect(missing.body.error.code).toBe('TAG_NOT_FOUND');

    const same = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'rename', tag: tagC, new_tag: ` ${tagC.toUpperCase()} ` })
      .expect(400);

    expect(same.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('auto-registers tags, updates tag metadata and bulk edits tags', async () => {
    const suffix = String(Date.now()).slice(-6);
    const firstPhone = phoneFrom(7);
    const secondPhone = phoneFrom(8);
    const autoTag = `auto-${suffix}`;
    const addedTag = `bulk-add-${suffix}`;
    const removedTag = `bulk-remove-${suffix}`;
    registryTags.add(autoTag);
    registryTags.add(addedTag);
    registryTags.add(removedTag);
    importedPhones.add(firstPhone);
    importedPhones.add(secondPhone);

    await db.wa_contacts.createMany({
      data: [
        { audience_id: defaultAudienceId, phone_e164: firstPhone, tags: [removedTag] },
        { audience_id: defaultAudienceId, phone_e164: secondPhone, tags: [removedTag] },
      ],
    });

    const first = await db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone } });
    const second = await db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: secondPhone } });

    await supertest(app)
      .put(`/v1/admin/whatsapp/contacts/${first.id}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ tags: [removedTag, autoTag] })
      .expect(200);

    expect(await db.wa_tags.findFirst({ where: { tag: autoTag } })).not.toBeNull();

    const meta = await supertest(app)
      .post('/v1/admin/whatsapp/tags/action')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'update', tag: autoTag, color: 'success', description: 'Automation tag' })
      .expect(200);

    expect(meta.body.data).toEqual({
      action: 'update',
      tag: autoTag,
      new_tag: null,
      contacts_updated: 0,
      color: 'success',
      description: 'Automation tag',
    });

    const list = await supertest(app)
      .get('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(list.body.data.tags).toContainEqual(
      expect.objectContaining({
        tag: autoTag,
        contact_count: 1,
        color: 'success',
        description: 'Automation tag',
      }),
    );

    const bulk = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        contact_ids: [first.id, second.id],
        add_tags: [` ${addedTag.toUpperCase()} `],
        remove_tags: [removedTag],
      })
      .expect(200);

    expect(bulk.body.data).toEqual({
      updated: 2,
      skipped: 0,
      added: [addedTag],
      removed: [removedTag],
    });

    const [firstAfter, secondAfter] = await Promise.all([
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone } }),
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: secondPhone } }),
    ]);
    expect(firstAfter.tags).toEqual([autoTag, addedTag]);
    expect(secondAfter.tags).toEqual([addedTag]);
    expect(await db.wa_tags.findFirst({ where: { tag: addedTag } })).not.toBeNull();

    const invalid = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ contact_ids: [first.id] })
      .expect(400);

    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('archives selected contacts, filters archived contacts and restores with tags', async () => {
    const suffix = String(Date.now()).slice(-6);
    const firstPhone = phoneFrom(5);
    const secondPhone = phoneFrom(6);
    const thirdPhone = phoneFrom(7);
    const keptTag = `kept-${suffix}`;
    const bulkTag = `bulk-${suffix}`;
    const restoredTag = `restored-${suffix}`;
    registryTags.add(keptTag);
    registryTags.add(bulkTag);
    registryTags.add(restoredTag);
    importedPhones.add(firstPhone);
    importedPhones.add(secondPhone);
    importedPhones.add(thirdPhone);

    await db.wa_contacts.createMany({
      data: [
        { audience_id: defaultAudienceId, phone_e164: firstPhone, tags: [keptTag] },
        { audience_id: defaultAudienceId, phone_e164: secondPhone, tags: [bulkTag] },
        { audience_id: defaultAudienceId, phone_e164: thirdPhone, tags: [bulkTag, keptTag] },
      ],
    });

    const [first, second, third] = await Promise.all([
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: firstPhone } }),
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: secondPhone } }),
      db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: thirdPhone } }),
    ]);

    const archiveSelected = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/archive')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'selected', contact_ids: [first.id], confirm_count: 1 })
      .expect(200);

    expect(archiveSelected.body.data).toEqual({ archived: 1, skipped: 0 });

    const archivedList = await supertest(app)
      .get(`/v1/admin/whatsapp/contacts?archived=true&q=${encodeURIComponent(firstPhone)}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(
      archivedList.body.data.items.map((item: { contact_id: string }) => item.contact_id),
    ).toContain(first.id);

    const activeList = await supertest(app)
      .get(`/v1/admin/whatsapp/contacts?archived=false&q=${encodeURIComponent(firstPhone)}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(activeList.body.data.items).toEqual([]);

    await supertest(app)
      .get(`/v1/admin/whatsapp/contacts/${first.id}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    const restoreSelected = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/restore')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ contact_ids: [first.id], tags: [` ${restoredTag.toUpperCase()} `] })
      .expect(200);

    expect(restoreSelected.body.data).toEqual({ restored: 1, skipped: 0 });
    expect(await db.wa_contacts.findFirstOrThrow({ where: { id: first.id } })).toMatchObject({
      archived_at: null,
      tags: [restoredTag],
    });
    expect(await db.wa_tags.findFirst({ where: { tag: restoredTag } })).not.toBeNull();

    const archiveByTag = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/archive')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'tag', tag: bulkTag, confirm_tag: bulkTag })
      .expect(200);

    expect(archiveByTag.body.data).toEqual({ archived: 2, skipped: 0 });

    const badConfirmation = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/archive')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'tag', tag: bulkTag, confirm_tag: keptTag })
      .expect(400);

    expect(badConfirmation.body.error.code).toBe('VALIDATION_ERROR');

    const tagsAfterArchive = await supertest(app)
      .get('/v1/admin/whatsapp/tags')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(tagsAfterArchive.body.data.tags).toContainEqual(
      expect.objectContaining({ tag: bulkTag, contact_count: 0 }),
    );

    const restoreBulk = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/restore')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ contact_ids: [second.id, third.id], tags: [keptTag] })
      .expect(200);

    expect(restoreBulk.body.data).toEqual({ restored: 2, skipped: 0 });

    const [secondAfterRestore, thirdAfterRestore] = await Promise.all([
      db.wa_contacts.findFirstOrThrow({ where: { id: second.id } }),
      db.wa_contacts.findFirstOrThrow({ where: { id: third.id } }),
    ]);
    expect(secondAfterRestore).toMatchObject({ archived_at: null, tags: [keptTag] });
    expect(thirdAfterRestore).toMatchObject({ archived_at: null, tags: [keptTag] });
    expect(await db.wa_tags.findFirst({ where: { tag: keptTag } })).not.toBeNull();

    const noTags = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/restore')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ contact_ids: [second.id], tags: [] })
      .expect(400);

    expect(noTags.body.error.code).toBe('VALIDATION_ERROR');

    const notArchived = await supertest(app)
      .post('/v1/admin/whatsapp/contacts/restore')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ contact_ids: [third.id], tags: [keptTag] })
      .expect(404);

    expect(notArchived.body.error.code).toBe('CONTACT_NOT_FOUND');
  });

  it('creates one contact, normalises the phone and rejects duplicates', async () => {
    const suffix = String(Date.now()).slice(-6);
    const phone = phoneFrom(9);
    const tag = `single-${suffix}`;
    registryTags.add(tag);
    importedPhones.add(phone);

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/contacts')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        phone_e164: phone,
        full_name: '  Single Contact  ',
        email: 'SINGLE@EXAMPLE.COM',
        tags: [` ${tag.toUpperCase()} `, tag],
        opt_in: true,
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      phone_e164: phone,
      full_name: 'Single Contact',
      email: 'single@example.com',
      tags: [tag],
      opt_in: true,
      opt_in_source: 'manual',
      is_suppressed: false,
    });

    expect(await db.wa_tags.findFirst({ where: { tag } })).not.toBeNull();

    const duplicate = await supertest(app)
      .post('/v1/admin/whatsapp/contacts')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phone, full_name: 'Again' })
      .expect(409);

    expect(duplicate.body.error.code).toBe('CONTACT_EXISTS');
    expect(duplicate.body.error.details).toEqual({
      contact_id: created.body.data.contact_id,
      archived: false,
    });

    await db.wa_contacts.updateMany({
      where: { id: created.body.data.contact_id },
      data: { archived_at: new Date() },
    });

    const archivedDuplicate = await supertest(app)
      .post('/v1/admin/whatsapp/contacts')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phone, full_name: 'Archived Again' })
      .expect(409);

    expect(archivedDuplicate.body.error.code).toBe('CONTACT_EXISTS');
    expect(archivedDuplicate.body.error.details).toEqual({
      contact_id: created.body.data.contact_id,
      archived: true,
    });

    const invalidPhone = await supertest(app)
      .post('/v1/admin/whatsapp/contacts')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: '12345', full_name: 'Bad Phone' })
      .expect(400);

    expect(invalidPhone.body.error.code).toBe('VALIDATION_ERROR');

    const missingName = await supertest(app)
      .post('/v1/admin/whatsapp/contacts')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: phoneFrom(10), full_name: '   ' })
      .expect(400);

    expect(missingName.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a phone update on an existing contact', async () => {
    const contact = await db.wa_contacts.findFirst({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: newPhone },
    });

    const response = await supertest(app)
      .put(`/v1/admin/whatsapp/contacts/${contact?.id}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ phone_e164: '+919999999999' })
      .expect(400);

    expect(response.body.error.code).toBe('PHONE_IMMUTABLE');
  });
});

describe.runIf(dbEnabled)('WhatsApp templates API', () => {
  const graphFetch = vi.fn();

  function graphResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  beforeAll(async () => {
    await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        whatsapp_waba_id: 'waba-test-123',
        whatsapp_access_token: 'token-graph',
        meta_graph_version: 'v23.0',
      })
      .expect(200);

    vi.stubGlobal('fetch', graphFetch);
  });

  beforeEach(() => {
    graphFetch.mockReset();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('enforces the header, footer and button text limits', async () => {
    const name = `${templatePrefix}_limits`;

    const longHeader = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        header: { type: 'text', text: 'H'.repeat(61) },
        body: 'Hello {{1}}.',
        buttons: [],
      })
      .expect(400);

    expect(longHeader.body.error.code).toBe('VALIDATION_ERROR');
    expect(longHeader.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'header.text' }),
    );

    const longFooter = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Hello {{1}}.',
        footer: 'F'.repeat(61),
        buttons: [],
      })
      .expect(400);

    expect(longFooter.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'footer' }),
    );

    const footerPlaceholder = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Hello.',
        footer: 'Reply {{1}}',
        buttons: [],
      })
      .expect(400);

    expect(footerPlaceholder.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'footer' }),
    );

    const longButton = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Hello {{1}}.',
        buttons: [{ type: 'QUICK_REPLY', text: 'B'.repeat(26) }],
      })
      .expect(400);

    expect(longButton.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons.0.text' }),
    );
  });

  it('enforces button counts, grouping and dynamic URL rules', async () => {
    const name = `${templatePrefix}_limits_multi`;

    const tooManyQuickReplies = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: Array.from({ length: 11 }, (_, index) => ({
          type: 'QUICK_REPLY',
          text: `Option ${index + 1}`,
        })),
      })
      .expect(400);

    expect(tooManyQuickReplies.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons' }),
    );

    const tooManyUrls = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [1, 2, 3].map((index) => ({
          type: 'URL',
          text: `Open ${index}`,
          url: `https://example.com/${index}`,
        })),
      })
      .expect(400);

    expect(tooManyUrls.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons' }),
    );

    const tooManyPhones = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [
          { type: 'PHONE_NUMBER', text: 'Call sales', phone_number: '+919876543210' },
          { type: 'PHONE_NUMBER', text: 'Call support', phone_number: '+919876543211' },
        ],
      })
      .expect(400);

    expect(tooManyPhones.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons' }),
    );

    const tooManyCopyCodes = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [
          { type: 'COPY_CODE', example: 'SAVE20' },
          { type: 'COPY_CODE', example: 'SAVE30' },
        ],
      })
      .expect(400);

    expect(tooManyCopyCodes.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons' }),
    );

    const ungrouped = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [
          { type: 'QUICK_REPLY', text: 'One' },
          { type: 'URL', text: 'Open', url: 'https://example.com' },
          { type: 'QUICK_REPLY', text: 'Two' },
        ],
      })
      .expect(400);

    expect(ungrouped.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons.2.type' }),
    );

    const missingExample = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/{{1}}' }],
      })
      .expect(400);

    expect(missingExample.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons.0.example' }),
    );

    const tokenNotAtEnd = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [
          {
            type: 'URL',
            text: 'Open',
            url: 'https://example.com/{{1}}/details',
            example: 'order',
          },
        ],
      })
      .expect(400);

    expect(tokenNotAtEnd.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons.0.url' }),
    );

    const wholeLink = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Choose an option.',
        buttons: [
          {
            type: 'URL',
            text: 'Open',
            url: '{{1}}',
            example: 'https://example.com/order',
          },
        ],
      })
      .expect(400);

    expect(wholeLink.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'buttons.0.url' }),
    );
  });

  it('submits all supported button types to Graph', async () => {
    const name = `${templatePrefix}_buttons`;
    const buttons = [
      {
        type: 'URL',
        text: 'Track order',
        url: 'https://example.com/track/{{1}}',
        example: 'A123',
      },
      { type: 'URL', text: 'Help centre', url: 'https://example.com/help' },
      { type: 'PHONE_NUMBER', text: 'Call us', phone_number: '+919876543210' },
      { type: 'COPY_CODE', example: 'SAVE20' },
      { type: 'QUICK_REPLY', text: 'Stop Promos' },
    ];

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'MARKETING',
        body: 'Choose what you need.',
        buttons,
      })
      .expect(201);

    expect(created.body.data.buttons).toEqual(buttons);

    graphFetch.mockResolvedValueOnce(
      graphResponse({ id: 'meta-template-buttons', status: 'PENDING', category: 'MARKETING' }),
    );

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${created.body.data.template_id as string}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const [, graphInit] = graphFetch.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(graphInit.body as string) as {
      name: string;
      language: string;
      category: string;
      components: Array<{ type: string; buttons?: unknown[] }>;
    };

    expect(payload.name).toBe(name);
    expect(payload.language).toBe('en_US');
    expect(payload.category).toBe('MARKETING');

    const buttonComponent = payload.components.find((component) => component.type === 'BUTTONS');

    expect(buttonComponent?.buttons).toEqual([
      {
        type: 'URL',
        text: 'Track order',
        url: 'https://example.com/track/{{1}}',
        example: ['A123'],
      },
      { type: 'URL', text: 'Help centre', url: 'https://example.com/help' },
      { type: 'PHONE_NUMBER', text: 'Call us', phone_number: '+919876543210' },
      { type: 'COPY_CODE', example: 'SAVE20' },
      { type: 'QUICK_REPLY', text: 'Stop Promos' },
    ]);
  });

  it('creates, edits, submits, syncs and versions a template', async () => {
    const name = `${templatePrefix}_lifecycle`;
    const body = 'Hi {{1}}, order {{2}} is ready.';

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        header: { type: 'text', text: 'Order update' },
        body,
        footer: 'RBMTutorHire',
        buttons: [{ type: 'QUICK_REPLY', text: 'Call me' }],
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      name,
      language: 'en_US',
      category: 'UTILITY',
      status: 'draft',
      version: 1,
      variables: 2,
      header: { type: 'text', text: 'Order update' },
      body,
      footer: 'RBMTutorHire',
      buttons: [{ type: 'QUICK_REPLY', text: 'Call me' }],
      meta_template_id: null,
    });

    const templateId = created.body.data.template_id as string;

    const detail = await supertest(app)
      .get(`/v1/admin/whatsapp/templates/${templateId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(detail.body.data).toMatchObject({
      template_id: templateId,
      name,
      status: 'draft',
      version: 1,
      has_media_header: false,
    });

    const missingDetail = await supertest(app)
      .get('/v1/admin/whatsapp/templates/00000000-0000-4000-8000-000000000000')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    expect(missingDetail.body.error.code).toBe('TEMPLATE_NOT_FOUND');

    const edited = await supertest(app)
      .put(`/v1/admin/whatsapp/templates/${templateId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        header: { type: 'text', text: 'Order status' },
        body: 'Hello {{1}}, your order is ready.',
        footer: 'RBMTutorHire',
        buttons: [{ type: 'URL', text: 'View order', url: 'https://example.com/orders' }],
      })
      .expect(200);

    expect(edited.body.data).toMatchObject({
      name,
      status: 'draft',
      version: 1,
      variables: 1,
      header: { type: 'text', text: 'Order status' },
      body: 'Hello {{1}}, your order is ready.',
      buttons: [{ type: 'URL', text: 'View order', url: 'https://example.com/orders' }],
    });

    graphFetch.mockResolvedValueOnce(
      graphResponse({ id: 'meta-template-1', status: 'PENDING', category: 'UTILITY' }),
    );

    const submitted = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${templateId}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(submitted.body.data).toMatchObject({
      status: 'pending',
      meta_template_id: 'meta-template-1',
    });
    expect(submitted.body.data.submitted_at).toEqual(expect.any(String));

    const [graphUrl, graphInit] = graphFetch.mock.calls[0] as [string, RequestInit];
    expect(graphUrl).toContain('/v23.0/waba-test-123/message_templates');
    expect((graphInit.headers as Record<string, string>).Authorization).toBe('Bearer token-graph');
    expect(JSON.parse(graphInit.body as string)).toMatchObject({
      name,
      language: 'en_US',
      category: 'UTILITY',
      components: [
        { type: 'HEADER', format: 'TEXT', text: 'Order status' },
        { type: 'BODY', text: 'Hello {{1}}, your order is ready.' },
        { type: 'FOOTER', text: 'RBMTutorHire' },
        {
          type: 'BUTTONS',
          buttons: [{ type: 'URL', text: 'View order', url: 'https://example.com/orders' }],
        },
      ],
    });

    const duplicate = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Another {{1}} template.',
        buttons: [],
      })
      .expect(409);

    expect(duplicate.body.error.code).toBe('TEMPLATE_NAME_TAKEN');

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-template-1',
            name,
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
          },
        ],
      }),
    );

    const approved = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${templateId}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(approved.body.data).toMatchObject({
      status: 'approved',
      meta_template_id: 'meta-template-1',
      rejection_reason: null,
    });
    expect(approved.body.data.approved_at).toEqual(expect.any(String));
    expect(approved.body.data.last_synced_at).toEqual(expect.any(String));

    const versioned = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Updated {{1}}, your order is ready.',
        buttons: [],
        based_on_template_id: templateId,
      })
      .expect(201);

    expect(versioned.body.data).toMatchObject({
      name,
      status: 'draft',
      version: 2,
      variables: 1,
    });

    const versionId = versioned.body.data.template_id as string;

    graphFetch.mockResolvedValueOnce(
      graphResponse({ id: 'meta-template-2', status: 'PENDING', category: 'UTILITY' }),
    );

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${versionId}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const list = await supertest(app)
      .get(`/v1/admin/whatsapp/templates?q=${encodeURIComponent(name)}&limit=50`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const listed = list.body.data.items as Array<{
      template_id: string;
      version: number;
      status: string;
    }>;
    expect(listed.find((item) => item.template_id === templateId)).toMatchObject({
      version: 1,
      status: 'approved',
    });
    expect(listed.find((item) => item.template_id === versionId)).toMatchObject({
      version: 2,
      status: 'pending',
    });

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-template-2',
            name,
            language: 'en_US',
            status: 'REJECTED',
            rejected_reason: 'Sample content is missing.',
          },
        ],
      }),
    );

    const rejected = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${versionId}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(rejected.body.data).toMatchObject({
      status: 'rejected',
      rejection_reason: 'Sample content is missing.',
    });

    const oldAfterRejection = await supertest(app)
      .get(`/v1/admin/whatsapp/templates/${templateId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(oldAfterRejection.body.data.status).toBe('approved');

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-template-2',
            name,
            language: 'en_US',
            status: 'SOMETHING_NEW',
          },
        ],
      }),
    );

    const unknownStatus = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${versionId}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(unknownStatus.body.data).toMatchObject({
      status: 'rejected',
      rejection_reason: 'Sample content is missing.',
    });

    const thirdVersion = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Updated again {{1}}, your order is ready.',
        buttons: [],
        based_on_template_id: versionId,
      })
      .expect(201);

    expect(thirdVersion.body.data).toMatchObject({
      name,
      status: 'draft',
      version: 3,
    });
    const thirdId = thirdVersion.body.data.template_id as string;

    graphFetch.mockResolvedValueOnce(
      graphResponse({ id: 'meta-template-3', status: 'PENDING', category: 'UTILITY' }),
    );

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${thirdId}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const oldWhileThirdPending = await supertest(app)
      .get(`/v1/admin/whatsapp/templates/${templateId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(oldWhileThirdPending.body.data.status).toBe('approved');

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-template-3',
            name,
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
          },
        ],
      }),
    );

    const thirdApproved = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${thirdId}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(thirdApproved.body.data).toMatchObject({
      status: 'approved',
      meta_template_id: 'meta-template-3',
    });

    const oldAfterApproval = await supertest(app)
      .get(`/v1/admin/whatsapp/templates/${templateId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(oldAfterApproval.body.data.status).toBe('disabled');
  });

  it('restores a disabled previous version when Meta rejects the pending version', async () => {
    const name = `${templatePrefix}_restore_rejected`;
    const old = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'disabled',
        version: 1,
        body: 'Old approved content.',
        meta_template_id: 'meta-restore-old',
        approved_at: new Date(),
      },
    });
    const pending = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'pending',
        version: 2,
        body: 'New content.',
        meta_template_id: 'meta-restore-new',
        submitted_at: new Date(),
      },
    });

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-restore-new',
            name,
            language: 'en_US',
            status: 'REJECTED',
            rejected_reason: 'Meta rejected the new version.',
          },
        ],
      }),
    );

    const rejected = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${pending.id}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(rejected.body.data).toMatchObject({
      status: 'rejected',
      rejection_reason: 'Meta rejected the new version.',
    });
    expect(await db.wa_templates.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({
      status: 'approved',
    });
  });

  it('blocks submitting a version while the old approved template is an acknowledgement template', async () => {
    const name = `${templatePrefix}_ack_in_use`;
    const approved = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        version: 1,
        body: 'You have been unsubscribed.',
        approved_at: new Date(),
      },
    });

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'You are unsubscribed from updates.',
        buttons: [],
        based_on_template_id: approved.id,
      })
      .expect(201);

    const versionId = created.body.data.template_id as string;
    const settings = await db.wa_settings.findFirstOrThrow();

    await db.wa_settings.update({
      where: { id: settings.id },
      data: { optout_template_id: approved.id },
    });

    try {
      graphFetch.mockClear();

      const blocked = await supertest(app)
        .post(`/v1/admin/whatsapp/templates/${versionId}/submit`)
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(409);

      expect(blocked.body.error.code).toBe('TEMPLATE_IN_USE');
      expect(blocked.body.error.message).toContain('acknowledgement template');
      expect(graphFetch).not.toHaveBeenCalled();
      expect(await db.wa_templates.findUniqueOrThrow({ where: { id: approved.id } })).toMatchObject(
        { status: 'approved' },
      );
      expect(await db.wa_templates.findUniqueOrThrow({ where: { id: versionId } })).toMatchObject({
        status: 'draft',
        meta_template_id: null,
      });
    } finally {
      await db.wa_settings.update({
        where: { id: settings.id },
        data: { optout_template_id: null },
      });
    }
  });

  it('rejects configuring an acknowledged template while a newer version is pending', async () => {
    const name = `${templatePrefix}_ack_pending`;
    const old = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        version: 1,
        body: 'You are unsubscribed.',
        approved_at: new Date(),
      },
    });

    await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'pending',
        version: 2,
        body: 'Updated unsubscribe reply.',
        meta_template_id: `meta_pending_${name}`,
        submitted_at: new Date(),
      },
    });

    const rejectedSettings = await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ optout_template_id: old.id })
      .expect(400);

    expect(rejectedSettings.body.error.code).toBe('VALIDATION_ERROR');
    expect(rejectedSettings.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'optout_template_id' }),
    );
  });

  it('rejects a new version created from a superseded source', async () => {
    const name = `${templatePrefix}_superseded`;
    const old = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'rejected',
        version: 1,
        body: 'Old rejected content.',
        rejection_reason: 'Rejected for the test',
      },
    });

    await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        version: 2,
        body: 'Current approved content.',
        approved_at: new Date(),
      },
    });

    const stale = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Stale revision.',
        buttons: [],
        based_on_template_id: old.id,
      })
      .expect(400);

    expect(stale.body.error.code).toBe('VALIDATION_ERROR');
    expect(stale.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'based_on_template_id' }),
    );
    expect(await db.wa_templates.count({ where: { name, language: 'en_US' } })).toBe(2);
  });

  it('blocks submitting a version while the approved template is used by a campaign', async () => {
    const name = `${templatePrefix}_in_use`;
    const campaignName = `${campaignPrefix}_blocking`;

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Order {{1}} is ready.',
        buttons: [],
      })
      .expect(201);

    const templateId = created.body.data.template_id as string;

    graphFetch.mockResolvedValueOnce(
      graphResponse({ id: 'meta-template-in-use', status: 'PENDING', category: 'UTILITY' }),
    );

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${templateId}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    graphFetch.mockResolvedValueOnce(
      graphResponse({
        data: [
          {
            id: 'meta-template-in-use',
            name,
            language: 'en_US',
            status: 'APPROVED',
            category: 'UTILITY',
          },
        ],
      }),
    );

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${templateId}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: campaignName,
        template_id: templateId,
        template_name: name,
        language: 'en_US',
        variable_mapping: [],
        audience: {},
        status: 'draft',
      },
    });

    const versioned = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'en_US',
        category: 'UTILITY',
        body: 'Updated order {{1}} is ready.',
        buttons: [],
        based_on_template_id: templateId,
      })
      .expect(201);

    graphFetch.mockClear();

    const blocked = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${versioned.body.data.template_id}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(409);

    expect(blocked.body.error.code).toBe('TEMPLATE_IN_USE');
    expect(blocked.body.error.message).toContain(campaignName);
    expect(blocked.body.error.message).toContain(
      'finish or cancel it before submitting the new version.',
    );
    expect(graphFetch).not.toHaveBeenCalled();
    expect(await db.wa_templates.findUniqueOrThrow({ where: { id: templateId } })).toMatchObject({
      status: 'approved',
    });
    expect(
      await db.wa_templates.findUniqueOrThrow({
        where: { id: versioned.body.data.template_id as string },
      }),
    ).toMatchObject({ status: 'draft', meta_template_id: null });
  });

  it('disables pending, approved or rejected templates and blocks templates in use', async () => {
    const approved = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_disable_approved`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        body: 'Hello there',
        approved_at: new Date(),
      },
    });

    const disabled = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${approved.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(disabled.body.data.status).toBe('disabled');
    expect(graphFetch).not.toHaveBeenCalled();

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${approved.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const rejected = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_disable_rejected`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'rejected',
        body: 'Hello there',
        rejection_reason: 'Rejected for the test',
      },
    });

    await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${rejected.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const pending = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_disable_pending`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'pending',
        body: 'Hello there',
        meta_template_id: 'meta-pending-disable',
        submitted_at: new Date(),
      },
    });

    const disabledPending = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${pending.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(disabledPending.body.data.status).toBe('disabled');

    const draft = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_disable_draft`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'draft',
        body: 'Hello there',
      },
    });

    const notAllowed = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${draft.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(409);

    expect(notAllowed.body.error.code).toBe('TEMPLATE_NOT_DISABLEABLE');

    const inUse = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_disable_in_use`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        body: 'Hello there',
        approved_at: new Date(),
      },
    });

    await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${campaignPrefix}_disable_blocking`,
        template_id: inUse.id,
        template_name: inUse.name,
        language: 'en_US',
        variable_mapping: [],
        audience: {},
        status: 'draft',
      },
    });

    const blocked = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${inUse.id}/disable`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(409);

    expect(blocked.body.error.code).toBe('TEMPLATE_IN_USE');
  });

  it('reports a pending template that Meta has not listed yet', async () => {
    const pending = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_not_visible`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'pending',
        body: 'Hello there',
        meta_template_id: 'meta-not-visible',
        submitted_at: new Date(),
      },
    });

    graphFetch.mockResolvedValueOnce(graphResponse({ data: [] }));

    const missing = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${pending.id}/sync`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(502);

    expect(missing.body.error.code).toBe('META_TEMPLATE_NOT_VISIBLE');

    const refreshed = await db.wa_templates.findUniqueOrThrow({ where: { id: pending.id } });
    expect(refreshed.status).toBe('pending');
    expect(refreshed.last_synced_at).not.toBeNull();
  });

  it('keeps a draft when Meta rejects the submission request', async () => {
    const name = `${templatePrefix}_meta_failure`;

    const created = await supertest(app)
      .post('/v1/admin/whatsapp/templates')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name,
        language: 'hi',
        category: 'MARKETING',
        body: 'Namaste {{1}}.',
        buttons: [],
      })
      .expect(201);

    const templateId = created.body.data.template_id as string;

    graphFetch.mockResolvedValueOnce(
      graphResponse(
        { error: { message: 'Invalid parameter', type: 'OAuthException', code: 100 } },
        400,
      ),
    );

    const failed = await supertest(app)
      .post(`/v1/admin/whatsapp/templates/${templateId}/submit`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(502);

    expect(failed.body.error.code).toBe('META_TEMPLATE_SUBMIT_FAILED');
    expect(failed.body.error.message).toContain('Invalid parameter');
    expect(graphFetch).toHaveBeenCalledTimes(1);
    expect(await db.wa_templates.findUniqueOrThrow({ where: { id: templateId } })).toMatchObject({
      status: 'draft',
      meta_template_id: null,
      submitted_at: null,
    });
  });
});

describe.runIf(dbEnabled)('WhatsApp sending and webhook processing', () => {
  const sendPrefix = `send_${Date.now()}`;
  const sendPhones = new Set<string>();
  const webhookWamids = new Set<string>();
  let outboundWamid: string;
  let recipientId: string;
  let optoutTemplateId: string;
  let optinTemplateId: string;

  function nextPhone(offset: number): string {
    const phone = `+9188${String((Date.now() + offset) % 100_000_000).padStart(8, '0')}`;
    sendPhones.add(phone);
    return phone;
  }

  async function saveSettings(values: Record<string, unknown>): Promise<void> {
    const existing = await db.wa_settings.findFirst();

    if (existing === null) {
      await db.wa_settings.create({ data: values as never });
    } else {
      await db.wa_settings.update({ where: { id: existing.id }, data: values as never });
    }
  }

  function webhookPayload(input: {
    type: 'text' | 'status';
    body?: string;
    wamid: string;
    status?: string;
    timestamp?: string;
    errors?: Array<{ code: number; title?: string; message?: string }>;
  }): string {
    if (input.type === 'status') {
      return JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_send',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: 'pn_send' },
                  statuses: [
                    {
                      id: input.wamid,
                      status: input.status,
                      timestamp: input.timestamp ?? String(Math.floor(Date.now() / 1000)),
                      recipient_id: '918800000000',
                      ...(input.errors === undefined ? {} : { errors: input.errors }),
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
    }

    return JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba_send',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: 'pn_send' },
                messages: [
                  {
                    id: input.wamid,
                    from: [...sendPhones].at(-1)?.slice(1),
                    timestamp: input.timestamp ?? String(Math.floor(Date.now() / 1000)),
                    type: 'text',
                    text: { body: input.body },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
  }

  async function postWebhook(raw: string) {
    return supertest(app)
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', metaSignature(Buffer.from(raw), 'send-secret'))
      .send(raw);
  }

  beforeAll(async () => {
    await saveSettings({
      whatsapp_phone_number_id: 'pn_send',
      whatsapp_access_token: 'send-token',
      whatsapp_app_secret: 'send-secret',
      whatsapp_verify_token: 'send-verify',
      send_rate_per_second: 80,
      send_burst: 80,
      same_number_min_gap_seconds: 1,
      marketing_cap_hours: 48,
      warmup_started_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    });

    const optout = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_optout`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        approved_at: new Date(),
        body: 'You have been unsubscribed.',
        variable_count: 0,
      },
    });
    const optin = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_optin`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        approved_at: new Date(),
        body: 'You are subscribed again.',
        variable_count: 0,
      },
    });
    optoutTemplateId = optout.id;
    optinTemplateId = optin.id;

    await saveSettings({ optout_template_id: optout.id, optin_template_id: optin.id });
  });

  afterAll(async () => {
    const conversations = await db.wa_conversations.findMany({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [...sendPhones] } },
      select: { id: true },
    });
    const conversationIds = conversations.map((conversation) => conversation.id);

    await db.wa_messages.deleteMany({
      where: { conversation_id: { in: conversationIds } },
    });
    await db.wa_outbound_queue.deleteMany({
      where: { conversation_id: { in: conversationIds } },
    });
    await db.wa_campaign_recipients.deleteMany({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [...sendPhones] } },
    });
    await db.wa_conversations.deleteMany({ where: { id: { in: conversationIds } } });
    await db.wa_campaigns.deleteMany({ where: { name: { startsWith: sendPrefix } } });
    await db.wa_contacts.deleteMany({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [...sendPhones] } } });
    await db.wa_templates.deleteMany({ where: { name: { startsWith: sendPrefix } } });
    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_send' } });
    await db.wa_webhook_events.deleteMany();
  });

  it('builds body and absolute URL-button components in button order', () => {
    expect(
      buildTemplateComponents({
        body: ['Asha'],
        button: [
          { button_index: 2, value: 'later' },
          { button_index: 0, value: 'promo' },
        ],
      }),
    ).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Asha' }] },
      {
        type: 'button',
        sub_type: 'url',
        index: 0,
        parameters: [{ type: 'text', text: 'promo' }],
      },
      {
        type: 'button',
        sub_type: 'url',
        index: 2,
        parameters: [{ type: 'text', text: 'later' }],
      },
    ]);
  });

  it('adds the saved copy-code value for copy-code template buttons', () => {
    expect(
      buildTemplateComponents(
        {
          body: ['Asha'],
          button: [{ button_index: 0, value: 'promo' }],
        },
        [
          { type: 'URL', text: 'Open', url: 'https://example.com/{{1}}' },
          { type: 'COPY_CODE', example: 'SAVE20' },
        ],
      ),
    ).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Asha' }] },
      {
        type: 'button',
        sub_type: 'url',
        index: 0,
        parameters: [{ type: 'text', text: 'promo' }],
      },
      {
        type: 'button',
        sub_type: 'copy_code',
        index: 1,
        parameters: [{ type: 'coupon_code', coupon_code: 'SAVE20' }],
      },
    ]);
  });

  it('drips one recipient, records the message and completes the campaign', async () => {
    const phone = nextPhone(11);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Send Contact' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_campaign`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}, open {{1}}.',
        variable_count: 1,
        buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/{{1}}' }],
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_running`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: {
          body: ['Asha'],
          button: [{ button_index: 0, value: 'promo' }],
        },
        next_attempt_at: new Date(0),
      },
    });
    recipientId = recipient.id;
    outboundWamid = `wamid.send.${Date.now()}`;
    const sendTemplate = vi.fn(async () => ({ messageId: outboundWamid }));
    const sender: WhatsappSender = { sendTemplate };

    const result = await drainCampaigns({ db, sender, logger });

    expect(result.sent).toBe(1);
    expect(sendTemplate).toHaveBeenCalledWith({
      to: phone.slice(1),
      templateName: template.name,
      language: 'en_US',
      components: [
        { type: 'body', parameters: [{ type: 'text', text: 'Asha' }] },
        {
          type: 'button',
          sub_type: 'url',
          index: 0,
          parameters: [{ type: 'text', text: 'promo' }],
        },
      ],
    });
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'sent', status_rank: 1, wamid: outboundWamid });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'completed',
    });
    expect(await db.wa_contacts.findFirstOrThrow({ where: { id: contact.id } })).toMatchObject({
      unanswered_marketing_count: 0,
      last_marketing_sent_at: null,
    });
    const sentMessage = await db.wa_messages.findUniqueOrThrow({
      where: { wamid: outboundWamid },
    });
    expect(sentMessage).toMatchObject({
      direction: 'outbound',
      kind: 'template',
      buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/promo' }],
    });
  });

  it('skips campaign sends while the latest number health check is stale', async () => {
    const now = new Date();
    const phone = nextPhone(51);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Stale Health Contact' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_stale_health`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hello.',
        variable_count: 0,
        buttons: [],
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_stale_health`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: now,
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        phone_e164: phone,
        full_name: 'Stale Health Contact',
        variables: { body: [], button: [] },
        next_attempt_at: new Date(0),
      },
    });
    const sendTemplate = vi.fn(async () => ({ messageId: `wamid.stale.${Date.now()}` }));

    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_send' } });
    await db.wa_number_health.create({
      data: {
        phone_number_id: 'pn_send',
        quality_rating: 'GREEN',
        is_send_blocked: false,
        checked_at: new Date(now.getTime() - 16 * 60 * 1000),
      },
    });

    try {
      const result = await drainCampaigns({
        db,
        sender: { sendTemplate },
        logger,
        now,
      });

      expect(result.sent).toBe(0);
      expect(sendTemplate).not.toHaveBeenCalled();
      expect(
        await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
      ).toMatchObject({ status: 'queued' });
      expect(
        await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } }),
      ).toMatchObject({ status: 'running' });
    } finally {
      await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_send' } });
      await db.wa_campaigns.deleteMany({ where: { id: campaign.id } });
      await db.wa_templates.deleteMany({ where: { id: template.id } });
      await db.wa_contacts.deleteMany({ where: { id: contact.id } });
    }
  });

  it('records an in-flight send when the campaign is cancelled during the Graph call', async () => {
    const phoneOne = nextPhone(31);
    const phoneTwo = nextPhone(1031);
    const contactOne = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phoneOne, full_name: 'Cancel One' },
    });
    const contactTwo = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phoneTwo, full_name: 'Cancel Two' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_cancel`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_cancel`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const first = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contactOne.id,
        phone_e164: phoneOne,
        full_name: contactOne.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const second = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contactTwo.id,
        phone_e164: phoneTwo,
        full_name: contactTwo.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(1),
      },
    });
    const wamid = `wamid.cancel.${Date.now()}`;
    const sendTemplate = vi.fn(async () => {
      await actOnWhatsappCampaign(db, campaign.id, { action: 'cancel' });
      return { messageId: wamid };
    });

    const result = await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(result.sent).toBe(1);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: first.id } }),
    ).toMatchObject({ status: 'sent', status_rank: 1, wamid, error_code: null });
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: second.id } }),
    ).toMatchObject({ status: 'cancelled', error_code: 'CAMPAIGN_CANCELLED' });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'cancelled',
    });
    expect(await db.wa_messages.count({ where: { wamid, direction: 'outbound' } })).toBe(1);
  });

  it('fails a stale claimed recipient as unknown instead of sending it twice', async () => {
    const phone = nextPhone(41000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Stale Claim' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_stale`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_stale`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
        claimed_at: new Date(Date.now() - 11 * 60 * 1000),
      },
    });
    const sendTemplate = vi.fn(async () => ({ messageId: `wamid.stale.${Date.now()}` }));

    const result = await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(sendTemplate).not.toHaveBeenCalled();
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({
      status: 'failed',
      status_rank: 4,
      attempts: 1,
      claimed_at: null,
      error_code: 'WA_SEND_UNKNOWN',
    });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'failed',
    });
  });

  it('records a late success for a recipient already failed as unknown', async () => {
    const phone = nextPhone(42000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Late Success' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_late`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_late`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const wamid = `wamid.late.${Date.now()}`;
    const sendTemplate = vi.fn(async () => {
      await db.wa_campaign_recipients.update({
        where: { id: recipient.id },
        data: {
          status: 'failed',
          status_rank: 4,
          status_at: new Date(),
          claimed_at: null,
          error_code: 'WA_SEND_UNKNOWN',
        },
      });
      return { messageId: wamid };
    });

    const result = await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'sent', status_rank: 1, wamid, error_code: null });
  });

  it('verifies the webhook challenge and rejects a bad signature', async () => {
    const challenge = await supertest(app)
      .get(
        '/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=send-verify&hub.challenge=challenge-123',
      )
      .expect(200);
    expect(challenge.text).toBe('challenge-123');

    await supertest(app)
      .get('/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x')
      .expect(403);

    const raw = webhookPayload({
      type: 'text',
      body: 'hello',
      wamid: `wamid.in.badsig.${Date.now()}`,
    });
    await supertest(app)
      .post('/whatsapp/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=bad')
      .send(raw)
      .expect(403);
  });

  it('handles STOP, dedupes redelivery, acknowledges once and processes START', async () => {
    const phone = nextPhone(21);
    await db.wa_contacts.create({ data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Stop Contact' } });
    const stopWamid = `wamid.in.stop.${Date.now()}`;
    webhookWamids.add(stopWamid);
    const stopPayload = webhookPayload({ type: 'text', body: 'STOP', wamid: stopWamid });

    const first = await postWebhook(stopPayload);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ received: true });

    const stopped = await db.wa_contacts.findFirstOrThrow({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: phone } });
    expect(stopped).toMatchObject({
      is_suppressed: true,
      suppression_reason: 'opt_out',
      opt_in: false,
      opt_in_source: 'inbound_reply',
    });
    expect(
      await db.wa_outbound_queue.count({
        where: { contact_id: stopped.id, template_id: optoutTemplateId, status: 'queued' },
      }),
    ).toBe(1);

    const duplicate = await postWebhook(stopPayload);
    expect(duplicate.status).toBe(200);
    expect(
      await db.wa_outbound_queue.count({
        where: { contact_id: stopped.id, template_id: optoutTemplateId },
      }),
    ).toBe(1);
    expect(await db.wa_messages.count({ where: { wamid: stopWamid, direction: 'inbound' } })).toBe(
      1,
    );

    const ackWamid = `wamid.send.ack.${Date.now()}`;
    const sendTemplate = vi.fn(async () => ({ messageId: ackWamid }));
    const queue = await drainQueue({ db, sender: { sendTemplate }, logger });

    expect(queue.sent).toBe(1);
    expect(
      await db.wa_outbound_queue.findFirstOrThrow({ where: { contact_id: stopped.id } }),
    ).toMatchObject({ status: 'sent', wamid: ackWamid });

    const startWamid = `wamid.in.start.${Date.now()}`;
    webhookWamids.add(startWamid);
    const started = await postWebhook(
      webhookPayload({ type: 'text', body: 'start', wamid: startWamid }),
    );
    expect(started.status).toBe(200);
    expect(await db.wa_contacts.findFirstOrThrow({ where: { id: stopped.id } })).toMatchObject({
      is_suppressed: false,
      opt_in: true,
      opt_in_source: 'inbound_reply',
    });
    expect(
      await db.wa_outbound_queue.count({
        where: { contact_id: stopped.id, template_id: optinTemplateId, status: 'queued' },
      }),
    ).toBe(1);
  });

  it('applies statuses forward, ignores failed-after-read and retries early statuses', async () => {
    const sendTemplate = vi.fn(async () => ({ messageId: outboundWamid }));
    const sender: WhatsappSender = { sendTemplate };
    await drainCampaigns({ db, sender, logger });
    const sendRecipient = await db.wa_campaign_recipients.findUniqueOrThrow({
      where: { id: recipientId },
    });
    expect(
      await db.wa_contacts.findFirstOrThrow({ where: { id: sendRecipient.contact_id! } }),
    ).toMatchObject({ unanswered_marketing_count: 0, last_marketing_sent_at: null });

    const timestamp = String(Math.floor(Date.now() / 1000));
    const delivered = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: outboundWamid,
        status: 'delivered',
        timestamp,
      }),
    );
    expect(delivered.status).toBe(200);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipientId } }),
    ).toMatchObject({ status: 'delivered', status_rank: 2 });
    const deliveredContact = await db.wa_contacts.findFirstOrThrow({
      where: { id: sendRecipient.contact_id! },
    });
    expect(deliveredContact).toMatchObject({ unanswered_marketing_count: 1 });
    expect(deliveredContact.last_marketing_sent_at).not.toBeNull();

    const read = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: outboundWamid,
        status: 'read',
        timestamp: String(Number(timestamp) + 1),
      }),
    );
    expect(read.status).toBe(200);
    expect(
      await db.wa_contacts.findFirstOrThrow({ where: { id: sendRecipient.contact_id! } }),
    ).toMatchObject({ unanswered_marketing_count: 1 });

    const lateFailure = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: outboundWamid,
        status: 'failed',
        timestamp: String(Number(timestamp) + 2),
      }),
    );
    expect(lateFailure.status).toBe(200);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipientId } }),
    ).toMatchObject({ status: 'read', status_rank: 3 });
    expect(
      await db.wa_messages.findFirstOrThrow({ where: { wamid: outboundWamid } }),
    ).toMatchObject({ status: 'read' });

    const unknownWamid = `wamid.unknown.${Date.now()}`;
    const early = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: unknownWamid,
        status: 'delivered',
        timestamp: '1797360000',
      }),
    );
    expect(early.status).toBe(502);
    expect(early.body.error.code).toBe('META_SEND_FAILED');
    expect(
      await db.wa_webhook_events.count({
        where: { event_key: { startsWith: `unmatched:status:${unknownWamid}:delivered:` } },
      }),
    ).toBe(1);

    const retried = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: unknownWamid,
        status: 'delivered',
        timestamp: '1797360000',
      }),
    );
    expect(retried.status).toBe(502);
    expect(
      await db.wa_webhook_events.count({
        where: { event_key: { startsWith: `unmatched:status:${unknownWamid}:delivered:` } },
      }),
    ).toBe(1);
  });

  it('records Meta status timestamp on status_at, message update and marketing exposure', async () => {
    const phone = nextPhone(53);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Meta Time Contact' },
    });
    const conversation = await db.wa_conversations.create({
      data: { contact_id: contact.id, phone_e164: phone },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_meta_time`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hello.',
        variable_count: 0,
        buttons: [],
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_meta_time`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const wamid = `wamid.meta_time.${Date.now()}`;
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: [], button: [] },
        status: 'sent',
        status_rank: 1,
        sent_at: new Date(),
        wamid,
      },
    });
    const message = await db.wa_messages.create({
      data: {
        conversation_id: conversation.id,
        direction: 'outbound',
        kind: 'template',
        body: 'Hello.',
        wamid,
        status: 'sent',
      },
    });
    const eventAt = new Date(Math.floor((Date.now() - 5 * 60 * 1000) / 1000) * 1000);

    try {
      const response = await postWebhook(
        webhookPayload({
          type: 'status',
          wamid,
          status: 'delivered',
          timestamp: String(Math.floor(eventAt.getTime() / 1000)),
        }),
      );

      expect(response.status).toBe(200);
      expect(
        await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
      ).toMatchObject({ status: 'delivered', status_rank: 2, status_at: eventAt });
      expect(
        await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } }),
      ).toMatchObject({ status: 'delivered', updated_at: eventAt });
      expect(
        await db.wa_contacts.findFirstOrThrow({ where: { id: contact.id } }),
      ).toMatchObject({ last_marketing_sent_at: eventAt, unanswered_marketing_count: 1 });
    } finally {
      await db.wa_conversations.deleteMany({ where: { contact_id: contact.id } });
      await db.wa_campaigns.deleteMany({ where: { id: campaign.id } });
      await db.wa_templates.deleteMany({ where: { id: template.id } });
      await db.wa_contacts.deleteMany({ where: { id: contact.id } });
    }
  });

  it('marks a completed campaign failed when webhooks fail every recipient', async () => {
    const phoneOne = nextPhone(55);
    const phoneTwo = nextPhone(56);
    const contactOne = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phoneOne, full_name: 'Webhook Fail One' },
    });
    const contactTwo = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phoneTwo, full_name: 'Webhook Fail Two' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_webhook_fail`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hello.',
        variable_count: 0,
        buttons: [],
      },
    });
    const createCampaign = (name: string) =>
      db.wa_campaigns.create({
        data: {
          audience_id: defaultAudienceId,
          name: `${sendPrefix}_${name}`,
          template_id: template.id,
          template_name: template.name,
          language: template.language,
          variable_mapping: [],
          audience: {},
          status: 'completed',
          started_at: new Date(),
          completed_at: new Date(),
        },
      });
    const campaignOne = await createCampaign('webhook_fail_all');
    const campaignTwo = await createCampaign('webhook_fail_mixed');
    const wamidOne = `wamid.webhook_fail.one.${Date.now()}`;
    const wamidTwoA = `wamid.webhook_fail.two_a.${Date.now()}`;
    const wamidTwoB = `wamid.webhook_fail.two_b.${Date.now()}`;
    const timestamp = String(Math.floor(Date.now() / 1000));

    try {
      await db.wa_campaign_recipients.create({
        data: {
          campaign_id: campaignOne.id,
          contact_id: contactOne.id,
          phone_e164: phoneOne,
          full_name: contactOne.full_name,
          variables: { body: [], button: [] },
          status: 'sent',
          status_rank: 1,
          sent_at: new Date(),
          wamid: wamidOne,
        },
      });
      await db.wa_campaign_recipients.createMany({
        data: [
          {
            campaign_id: campaignTwo.id,
            contact_id: contactOne.id,
            phone_e164: phoneOne,
            full_name: contactOne.full_name,
            variables: { body: [], button: [] },
            status: 'sent',
            status_rank: 1,
            sent_at: new Date(),
            wamid: wamidTwoA,
          },
          {
            campaign_id: campaignTwo.id,
            contact_id: contactTwo.id,
            phone_e164: phoneTwo,
            full_name: contactTwo.full_name,
            variables: { body: [], button: [] },
            status: 'sent',
            status_rank: 1,
            sent_at: new Date(),
            wamid: wamidTwoB,
          },
        ],
      });

      const failedAll = await postWebhook(
        webhookPayload({
          type: 'status',
          wamid: wamidOne,
          status: 'failed',
          timestamp,
          errors: [{ code: 131026, message: 'Undeliverable' }],
        }),
      );
      expect(failedAll.status).toBe(200);
      expect(
        await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaignOne.id } }),
      ).toMatchObject({ status: 'failed' });

      const failedSome = await postWebhook(
        webhookPayload({
          type: 'status',
          wamid: wamidTwoA,
          status: 'failed',
          timestamp,
          errors: [{ code: 131026, message: 'Undeliverable' }],
        }),
      );
      expect(failedSome.status).toBe(200);
      expect(
        await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaignTwo.id } }),
      ).toMatchObject({ status: 'completed' });
    } finally {
      await db.wa_campaigns.deleteMany({ where: { id: { in: [campaignOne.id, campaignTwo.id] } } });
      await db.wa_templates.deleteMany({ where: { id: template.id } });
      await db.wa_contacts.deleteMany({
        where: { id: { in: [contactOne.id, contactTwo.id] } },
      });
    }
  });

  it('clears old delivery fields on retry and ignores old statuses for a queued row', async () => {
    const phone = nextPhone(43000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Retry Reset' },
    });
    const conversation = await db.wa_conversations.create({
      data: { contact_id: contact.id, phone_e164: phone },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_retry`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_retry`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const oldWamid = `wamid.retry.old.${Date.now()}`;
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
        status: 'failed',
        status_rank: 4,
        attempts: 1,
        wamid: oldWamid,
        sent_at: new Date(Date.now() - 60_000),
        status_at: new Date(Date.now() - 30_000),
        error_code: '131026',
        error_message: 'Cannot receive.',
      },
    });
    await db.wa_messages.create({
      data: {
        conversation_id: conversation.id,
        direction: 'outbound',
        kind: 'template',
        body: 'Hi Asha.',
        wamid: oldWamid,
        status: 'sent',
      },
    });

    await actOnWhatsappCampaign(db, campaign.id, { action: 'retry_failed' });

    const reset = await db.wa_campaign_recipients.findUniqueOrThrow({
      where: { id: recipient.id },
    });
    expect(reset).toMatchObject({
      status: 'queued',
      status_rank: 0,
      wamid: null,
      sent_at: null,
      error_code: null,
    });
    expect(reset.status_at?.getTime()).toBeGreaterThan(Date.now() - 5000);

    const late = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: oldWamid,
        status: 'delivered',
        timestamp: '1797360100',
      }),
    );
    expect(late.status).toBe(200);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'queued', status_rank: 0 });
    expect(
      await db.wa_messages.findFirstOrThrow({ where: { wamid: oldWamid } }),
    ).toMatchObject({ status: 'delivered' });

    await db.wa_campaign_recipients.update({
      where: { id: recipient.id },
      data: { wamid: oldWamid },
    });
    const legacy = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid: oldWamid,
        status: 'read',
        timestamp: '1797360200',
      }),
    );
    expect(legacy.status).toBe(200);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'queued', status_rank: 0 });

    await actOnWhatsappCampaign(db, campaign.id, { action: 'cancel' });
  });

  it('does not count a marketing send that Meta reports failed', async () => {
    const phone = nextPhone(44000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Failed Marketing' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_failed_marketing`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_failed_marketing`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const wamid = `wamid.failed.marketing.${Date.now()}`;
    const drained = await drainCampaigns({
      db,
      sender: { sendTemplate: vi.fn(async () => ({ messageId: wamid })) },
      logger,
    });
    expect(drained.sent).toBe(1);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'sent', wamid });

    const failed = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid,
        status: 'failed',
        timestamp: String(Math.floor(Date.now() / 1000)),
        errors: [{ code: 131031, title: 'Business Account locked' }],
      }),
    );
    expect(failed.status).toBe(200);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'failed', status_rank: 4, error_code: '131031' });
    expect(await db.wa_contacts.findFirstOrThrow({ where: { id: contact.id } })).toMatchObject({
      unanswered_marketing_count: 0,
      last_marketing_sent_at: null,
    });
  });

  it('waits for a campaign row lock before acting on a campaign', async () => {
    const phone = nextPhone(45000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Locked Campaign' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_locked`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_locked`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        status: 'failed',
        status_rank: 4,
        attempts: 1,
        error_code: '131026',
        error_message: 'Cannot receive.',
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });

    let lockAcquired!: () => void;
    let releaseLock!: () => void;
    const acquired = new Promise<void>((resolve) => {
      lockAcquired = resolve;
    });
    const held = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const lockTransaction = db.$transaction(async (transaction) => {
      await transaction.$queryRaw`
        SELECT "id" FROM "wa_campaigns" WHERE "id" = ${campaign.id}::uuid FOR UPDATE
      `;
      lockAcquired();
      await held;
    });
    await acquired;

    let settled = false;
    const action = actOnWhatsappCampaign(db, campaign.id, {
      action: 'retry_failed',
    }).then((result) => {
      settled = true;
      return result;
    });

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(settled).toBe(false);

    releaseLock();
    await lockTransaction;
    await action;
    expect(settled).toBe(true);

    const retried = await db.wa_campaign_recipients.findUniqueOrThrow({
      where: { id: recipient.id },
    });
    expect(retried).toMatchObject({ status: 'queued', status_rank: 0 });

    const cancel = await actOnWhatsappCampaign(db, campaign.id, { action: 'cancel' });
    expect(cancel).toMatchObject({ status: 'cancelled' });
    expect(
      await db.wa_campaign_recipients.count({
        where: { campaign_id: campaign.id, status: 'queued' },
      }),
    ).toBe(0);
  });

  it('fails a snapshot recipient whose contact was archived before sending', async () => {
    const phone = nextPhone(46000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Archived Snapshot' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_archived`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_archived`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const archivedAt = new Date();
    await db.wa_contacts.updateMany({
      where: { id: contact.id },
      data: { archived_at: archivedAt },
    });
    const sendTemplate = vi.fn(async () => ({ messageId: `wamid.archived.${Date.now()}` }));

    const result = await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(sendTemplate).not.toHaveBeenCalled();
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({
      status: 'failed',
      status_rank: 4,
      error_code: 'CONTACT_ARCHIVED',
      error_message: 'This contact is archived.',
    });
    expect(await db.wa_contacts.findFirstOrThrow({ where: { id: contact.id } })).toMatchObject({
      archived_at: archivedAt,
      last_sent_at: null,
    });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'failed',
    });
  });

  it('completes a campaign paused while its last send is in flight', async () => {
    const phone = nextPhone(47000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Pause In Flight' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_pause_flight`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_pause_flight`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'running',
        started_at: new Date(),
      },
    });
    const recipient = await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const wamid = `wamid.pause.flight.${Date.now()}`;
    const sendTemplate = vi.fn(async () => {
      await actOnWhatsappCampaign(db, campaign.id, { action: 'pause' });
      return { messageId: wamid };
    });

    const result = await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(result.sent).toBe(1);
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({ status: 'sent', wamid });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'completed',
      paused_reason: null,
      paused_at: null,
    });
  });

  it('completes an already paused campaign that has no queued recipients', async () => {
    const phone = nextPhone(48000001);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Paused Empty' },
    });
    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_paused_empty`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}.',
        variable_count: 1,
      },
    });
    const campaign = await db.wa_campaigns.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${sendPrefix}_paused_empty`,
        template_id: template.id,
        template_name: template.name,
        language: template.language,
        variable_mapping: [],
        audience: {},
        status: 'paused',
        paused_reason: 'operator',
        paused_at: new Date(),
        started_at: new Date(),
      },
    });
    await db.wa_campaign_recipients.create({
      data: {
        campaign_id: campaign.id,
        contact_id: contact.id,
        phone_e164: phone,
        full_name: contact.full_name,
        variables: { body: ['Asha'], button: [] },
        status: 'sent',
        status_rank: 1,
        sent_at: new Date(),
        wamid: `wamid.paused.${Date.now()}`,
        next_attempt_at: new Date(0),
        queued_at: new Date(0),
      },
    });
    const sendTemplate = vi.fn(async () => ({ messageId: `unused.${Date.now()}` }));

    await drainCampaigns({ db, sender: { sendTemplate }, logger });

    expect(sendTemplate).not.toHaveBeenCalled();
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaign.id } })).toMatchObject({
      status: 'completed',
      paused_reason: null,
      paused_at: null,
    });
  });

  it('updates a queue message status without requiring a campaign recipient', async () => {
    const phone = nextPhone(22);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Queue Contact' },
    });
    const conversation = await db.wa_conversations.create({
      data: { contact_id: contact.id, phone_e164: phone },
    });
    const wamid = `wamid.send.queue.${Date.now()}`;
    webhookWamids.add(wamid);
    await db.wa_messages.create({
      data: {
        conversation_id: conversation.id,
        direction: 'outbound',
        kind: 'template',
        body: 'You have been unsubscribed.',
        wamid,
        status: 'sent',
      },
    });

    const response = await postWebhook(
      webhookPayload({ type: 'status', wamid, status: 'delivered' }),
    );

    expect(response.status).toBe(200);
    expect(await db.wa_messages.findFirstOrThrow({ where: { wamid } })).toMatchObject({
      status: 'delivered',
    });
  });

  it('stores the Meta reason when an outbound message fails', async () => {
    const phone = nextPhone(23);
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: 'Failed Contact' },
    });
    const conversation = await db.wa_conversations.create({
      data: { contact_id: contact.id, phone_e164: phone },
    });
    const wamid = `wamid.send.failed.${Date.now()}`;
    webhookWamids.add(wamid);
    const message = await db.wa_messages.create({
      data: {
        conversation_id: conversation.id,
        direction: 'outbound',
        kind: 'text',
        body: 'Hello',
        wamid,
        status: 'sent',
      },
    });

    const response = await postWebhook(
      webhookPayload({
        type: 'status',
        wamid,
        status: 'failed',
        errors: [
          {
            code: 131026,
            title: 'Message undeliverable',
            message: 'Recipient has not opted in',
          },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({
      status: 'failed',
      error_code: '131026',
      error_message: 'Recipient has not opted in',
    });
  });
});

describe.runIf(dbEnabled)('WhatsApp inbox API', () => {
  const inboxPrefix = `inbox_${Date.now()}`;
  const inboxPhones = new Set<string>();
  const conversationIds: string[] = [];
  let openConversationId: string;
  let closedConversationId: string;
  let closedWindowConversationId: string;
  let suppressedConversationId: string;
  let cappedConversationId: string;
  let openPhone: string;
  let closedPhone: string;
  let closedWindowPhone: string;
  let approvedTemplateId: string;
  let mediaTemplateId: string;
  let draftTemplateId: string;
  let marketingTemplateId: string;
  let dynamicUrlTemplateId: string;

  function nextInboxPhone(offset: number): string {
    const phone = `+9177${String((Date.now() + offset) % 100_000_000).padStart(8, '0')}`;
    inboxPhones.add(phone);
    return phone;
  }

  async function createThread(input: {
    phone: string;
    name: string;
    isOpen: boolean;
    unreadCount: number;
    lastInboundAt: Date | null;
    lastMessageAt: Date | null;
    preview: string | null;
  }): Promise<string> {
    const contact = await db.wa_contacts.create({
      data: { audience_id: defaultAudienceId, phone_e164: input.phone, full_name: input.name },
    });
    const conversation = await db.wa_conversations.create({
      data: {
        contact_id: contact.id,
        phone_e164: input.phone,
        is_open: input.isOpen,
        unread_count: input.unreadCount,
        last_inbound_at: input.lastInboundAt,
        last_message_at: input.lastMessageAt,
        last_message_preview: input.preview,
      },
    });

    conversationIds.push(conversation.id);
    return conversation.id;
  }

  beforeAll(async () => {
    const now = Date.now();

    openPhone = nextInboxPhone(1);
    closedPhone = nextInboxPhone(2);
    closedWindowPhone = nextInboxPhone(3);
    const suppressedPhone = nextInboxPhone(4);
    const cappedPhone = nextInboxPhone(5);
    openConversationId = await createThread({
      phone: openPhone,
      name: 'Inbox Open',
      isOpen: true,
      unreadCount: 2,
      lastInboundAt: new Date(now - 60 * 60 * 1000),
      lastMessageAt: new Date(now - 5 * 60 * 1000),
      preview: 'Reply from admin',
    });
    closedConversationId = await createThread({
      phone: closedPhone,
      name: 'Inbox Closed',
      isOpen: false,
      unreadCount: 0,
      lastInboundAt: new Date(now - 30 * 24 * 60 * 60 * 1000),
      lastMessageAt: new Date(now - 29 * 24 * 60 * 60 * 1000),
      preview: 'Old customer reply',
    });
    closedWindowConversationId = await createThread({
      phone: closedWindowPhone,
      name: 'Inbox Never Opened',
      isOpen: true,
      unreadCount: 1,
      lastInboundAt: null,
      lastMessageAt: new Date(now - 2 * 60 * 60 * 1000),
      preview: 'Campaign message',
    });
    suppressedConversationId = await createThread({
      phone: suppressedPhone,
      name: 'Inbox Suppressed',
      isOpen: true,
      unreadCount: 0,
      lastInboundAt: new Date(now - 60 * 60 * 1000),
      lastMessageAt: null,
      preview: null,
    });
    cappedConversationId = await createThread({
      phone: cappedPhone,
      name: 'Inbox Capped',
      isOpen: true,
      unreadCount: 0,
      lastInboundAt: null,
      lastMessageAt: null,
      preview: null,
    });

    await db.wa_contacts.updateMany({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: suppressedPhone },
      data: { is_suppressed: true, suppression_reason: 'opt_out', opt_in: false },
    });
    await db.wa_contacts.updateMany({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: cappedPhone },
      data: { last_marketing_sent_at: new Date(now - 60 * 60 * 1000) },
    });

    const approvedTemplate = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${inboxPrefix}_reply`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}, your tutor is {{2}}.',
        variable_count: 2,
        buttons: [
          { type: 'URL', text: 'Open portal', url: 'https://example.com/portal' },
          { type: 'QUICK_REPLY', text: 'Call me' },
        ],
      },
    });
    const mediaTemplate = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${inboxPrefix}_media`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        approved_at: new Date(),
        header: { type: 'image' },
        body: 'See the attached image.',
        variable_count: 0,
      },
    });
    const draftTemplate = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${inboxPrefix}_draft`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'draft',
        body: 'Draft template.',
        variable_count: 0,
      },
    });
    const marketingTemplate = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${inboxPrefix}_marketing`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'A new offer is available.',
        variable_count: 0,
      },
    });
    const dynamicUrlTemplate = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${inboxPrefix}_dynamic_url`,
        language: 'en_US',
        category: 'UTILITY',
        status: 'approved',
        approved_at: new Date(),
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
    approvedTemplateId = approvedTemplate.id;
    mediaTemplateId = mediaTemplate.id;
    draftTemplateId = draftTemplate.id;
    marketingTemplateId = marketingTemplate.id;
    dynamicUrlTemplateId = dynamicUrlTemplate.id;

    await db.wa_messages.createMany({
      data: [
        {
          conversation_id: openConversationId,
          direction: 'inbound',
          kind: 'text',
          body: 'Hello there',
          wamid: `${inboxPrefix}:in-1`,
          sent_at: new Date(now - 10 * 60 * 1000),
        },
        {
          conversation_id: openConversationId,
          direction: 'outbound',
          kind: 'text',
          body: 'Reply from admin',
          wamid: `${inboxPrefix}:out-1`,
          status: 'read',
          sent_by: 'admin',
          sent_at: new Date(now - 5 * 60 * 1000),
        },
        {
          conversation_id: openConversationId,
          direction: 'note',
          kind: 'note',
          body: 'Follow up tomorrow',
          sent_by: 'admin',
          sent_at: new Date(now - 4 * 60 * 1000),
        },
      ],
    });
  });

  afterAll(async () => {
    await db.wa_webhook_events.deleteMany({
      where: { event_key: { contains: `${inboxPrefix}:reopen` } },
    });
    await db.wa_messages.deleteMany({
      where: { conversation_id: { in: conversationIds } },
    });
    await db.wa_conversations.deleteMany({ where: { id: { in: conversationIds } } });
    await db.wa_contacts.deleteMany({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [...inboxPhones] } } });
    await db.wa_templates.deleteMany({ where: { name: { startsWith: inboxPrefix } } });
    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_send' } });
  });

  it('lists and filters conversations with unread and window totals', async () => {
    const response = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ q: openPhone, limit: 10 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0]).toMatchObject({
      conversation_id: openConversationId,
      phone_e164: openPhone,
      full_name: 'Inbox Open',
      is_open: true,
      unread_count: 2,
      last_message_preview: 'Reply from admin',
    });
    expect(response.body.data.unread_total).toBeGreaterThanOrEqual(3);
    expect(response.body.data.open_window_total).toBeGreaterThanOrEqual(1);

    const open = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ filter: 'open', limit: 200 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const openIds = (open.body.data.items as Array<{ conversation_id: string }>).map(
      (item) => item.conversation_id,
    );
    expect(openIds).toContain(openConversationId);
    expect(openIds).toContain(closedWindowConversationId);
    expect(openIds).not.toContain(closedConversationId);

    const unread = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ filter: 'unread', limit: 200 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const unreadIds = (unread.body.data.items as Array<{ conversation_id: string }>).map(
      (item) => item.conversation_id,
    );
    expect(unreadIds).toContain(openConversationId);
    expect(unreadIds).toContain(closedWindowConversationId);
    expect(unreadIds).not.toContain(closedConversationId);

    const windowOpen = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ filter: 'window_open', limit: 200 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const windowOpenIds = (windowOpen.body.data.items as Array<{ conversation_id: string }>).map(
      (item) => item.conversation_id,
    );
    expect(windowOpenIds).toContain(openConversationId);
    expect(windowOpenIds).not.toContain(closedConversationId);

    const windowClosed = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ filter: 'window_closed', limit: 200 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const windowClosedIds = (
      windowClosed.body.data.items as Array<{ conversation_id: string }>
    ).map((item) => item.conversation_id);
    expect(windowClosedIds).toContain(closedConversationId);
    expect(windowClosedIds).toContain(closedWindowConversationId);
    expect(windowClosedIds).not.toContain(openConversationId);
  });

  it('returns a thread with messages, notes and the derived window', async () => {
    const response = await supertest(app)
      .get(`/v1/admin/whatsapp/conversations/${openConversationId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.conversation.conversation_id).toBe(openConversationId);
    expect(response.body.data.window).toMatchObject({
      is_open: true,
      expires_at: expect.any(String),
    });
    expect(response.body.data.messages).toHaveLength(2);
    expect(response.body.data.messages[0]).toMatchObject({
      direction: 'outbound',
      kind: 'text',
      body: 'Reply from admin',
      status: 'read',
      media: null,
      buttons: [],
    });
    expect(response.body.data.messages[1]).toMatchObject({
      direction: 'inbound',
      kind: 'text',
      body: 'Hello there',
      status: null,
      buttons: [],
    });
    expect(response.body.data.notes).toEqual([
      expect.objectContaining({
        body: 'Follow up tomorrow',
        author: 'admin',
      }),
    ]);
    expect(response.body.data.has_more).toBe(false);

    const older = await supertest(app)
      .get(`/v1/admin/whatsapp/conversations/${openConversationId}`)
      .query({ before: response.body.data.messages[0].sent_at })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(older.body.data.messages).toHaveLength(1);
    expect(older.body.data.messages[0].body).toBe('Hello there');
  });

  it('returns the template buttons for a template message in the thread', async () => {
    const templateConversationId = await createThread({
      phone: nextInboxPhone(6),
      name: 'Inbox Template',
      isOpen: true,
      unreadCount: 0,
      lastInboundAt: null,
      lastMessageAt: new Date(),
      preview: 'Open your booking.',
    });
    await db.wa_messages.create({
      data: {
        conversation_id: templateConversationId,
        direction: 'outbound',
        kind: 'template',
        body: 'Open your booking.',
        template_id: dynamicUrlTemplateId,
        status: 'sent',
        wamid: `${inboxPrefix}:template-buttons-legacy`,
        sent_at: new Date(Date.now() - 1000),
      },
    });
    await db.wa_messages.create({
      data: {
        conversation_id: templateConversationId,
        direction: 'outbound',
        kind: 'template',
        body: 'Open your booking.',
        buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/bookings/ABC123' }],
        template_id: dynamicUrlTemplateId,
        status: 'sent',
        wamid: `${inboxPrefix}:template-buttons-snapshot`,
        sent_at: new Date(),
      },
    });

    const response = await supertest(app)
      .get(`/v1/admin/whatsapp/conversations/${templateConversationId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.messages[0]).toMatchObject({
      kind: 'template',
      body: 'Open your booking.',
      buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/bookings/ABC123' }],
    });
    expect(response.body.data.messages[1]).toMatchObject({
      kind: 'template',
      body: 'Open your booking.',
      buttons: [
        {
          type: 'URL',
          text: 'Open',
          url: 'https://example.com/bookings/{{1}}',
          example: 'ABC123',
        },
      ],
    });
  });

  it('marks a thread read and clears its unread count', async () => {
    await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/read`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    const response = await supertest(app)
      .get('/v1/admin/whatsapp/conversations')
      .query({ q: openPhone, limit: 10 })
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.data.items[0].unread_count).toBe(0);
  });

  it('streams authenticated inbox update events after commits', async () => {
    await supertest(app).get('/v1/admin/whatsapp/events').set('Origin', origin).expect(401);

    const server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    const port = (server.address() as AddressInfo).port;
    const abortController = new AbortController();
    let noteId: string | null = null;

    try {
      const stream = await fetch(`http://127.0.0.1:${port}/v1/admin/whatsapp/events`, {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${accessToken}`,
        },
        signal: abortController.signal,
      });

      expect(stream.status).toBe(200);
      expect(stream.headers.get('content-type')).toContain('text/event-stream');
      expect(stream.headers.get('cache-control')).toBe('no-cache, no-transform');
      expect(stream.headers.get('x-accel-buffering')).toBe('no');
      expect(stream.body).not.toBeNull();

      const reader = stream.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      async function readWithTimeout(): Promise<ReadableStreamReadResult<Uint8Array>> {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Timed out waiting for SSE.')), 3_000);

          reader.read().then(
            (chunk) => {
              clearTimeout(timer);
              resolve(chunk);
            },
            (error: unknown) => {
              clearTimeout(timer);
              reject(error);
            },
          );
        });
      }

      async function readEvent(): Promise<Record<string, unknown>> {
        for (;;) {
          const boundary = /\r?\n\r?\n/.exec(buffer);

          if (boundary !== null) {
            const block = buffer.slice(0, boundary.index);
            buffer = buffer.slice(boundary.index + boundary[0].length);
            const data = block
              .split(/\r?\n/)
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart())
              .join('\n');

            if (data !== '') {
              return JSON.parse(data) as Record<string, unknown>;
            }

            continue;
          }

          const chunk = await readWithTimeout();

          if (chunk.done) {
            throw new Error('SSE stream closed before an event arrived.');
          }

          buffer += decoder.decode(chunk.value, { stream: true });
        }
      }

      const note = await createWhatsappConversationNote(db, openConversationId, {
        body: `Stream note ${Date.now()}`,
      });
      noteId = note.note_id;

      const threadEvent = await readEvent();
      expect(threadEvent).toMatchObject({
        type: 'inbox.updated',
        conversation_id: openConversationId,
        scope: 'thread',
      });
      expect(Number.isNaN(Date.parse(String(threadEvent.occurred_at)))).toBe(false);

      await markWhatsappConversationRead(db, openConversationId);

      const inboxEvent = await readEvent();
      expect(inboxEvent).toMatchObject({
        type: 'inbox.updated',
        conversation_id: openConversationId,
        scope: 'inbox',
      });

      await reader.cancel();
    } finally {
      abortController.abort();

      if (noteId !== null) {
        await db.wa_messages.deleteMany({ where: { id: noteId } });
      }

      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  }, 15_000);

  it('closes and reopens a thread, and validates its state body', async () => {
    const closed = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/state`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ is_open: false })
      .expect(200);

    expect(closed.body.data).toMatchObject({
      conversation_id: openConversationId,
      is_open: false,
    });

    const reopened = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/state`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ is_open: true })
      .expect(200);

    expect(reopened.body.data.is_open).toBe(true);

    const invalid = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/state`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({})
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('reopens a closed thread when a new inbound message arrives', async () => {
    const before = await db.wa_conversations.findUniqueOrThrow({
      where: { id: closedConversationId },
    });
    const wamid = `${inboxPrefix}:reopen`;

    await processMetaWebhook(
      db,
      {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_send',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: 'pn_send' },
                  messages: [
                    {
                      id: wamid,
                      from: closedPhone.slice(1),
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      type: 'text',
                      text: { body: 'Reopened' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      { now: new Date() },
    );

    const after = await db.wa_conversations.findUniqueOrThrow({
      where: { id: closedConversationId },
    });

    expect(after.is_open).toBe(true);
    expect(after.unread_count).toBe(before.unread_count + 1);
    expect(after.last_message_preview).toBe('Reopened');
  });

  it('sends a free-form text reply inside the open window', async () => {
    const originalMode = config.WA_GRAPH_MODE;
    config.WA_GRAPH_MODE = 'simulator';

    try {
      const response = await supertest(app)
        .post(`/v1/admin/whatsapp/conversations/${openConversationId}/messages`)
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Origin', origin)
        .send({ kind: 'text', body: 'Thanks for reaching out.' });

      expect(response.status).toBe(201);
      expect(response.body.data.status).toBe('sent');
      expect(response.body.data.wamid).toEqual(expect.any(String));
      expect(response.body.data.window_expires_at).toEqual(expect.any(String));

      const message = await db.wa_messages.findUnique({
        where: { id: response.body.data.message_id },
      });
      expect(message).toMatchObject({
        conversation_id: openConversationId,
        direction: 'outbound',
        kind: 'text',
        body: 'Thanks for reaching out.',
        status: 'sent',
        sent_by: 'admin',
      });

      const conversation = await db.wa_conversations.findUnique({
        where: { id: openConversationId },
      });
      expect(conversation?.last_message_preview).toBe('Thanks for reaching out.');

      const contact = await db.wa_contacts.findFirst({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: openPhone } });
      expect(contact?.last_sent_at).not.toBeNull();
    } finally {
      config.WA_GRAPH_MODE = originalMode;
    }
  });

  it('rejects text outside the window and empty text bodies', async () => {
    const closed = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'text', body: 'Are you still there?' });

    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('WINDOW_CLOSED');

    const empty = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'text', body: '   ' });

    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('sends an approved template outside the window without reopening it', async () => {
    const originalMode = config.WA_GRAPH_MODE;
    config.WA_GRAPH_MODE = 'simulator';

    try {
      const response = await supertest(app)
        .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Origin', origin)
        .send({
          kind: 'template',
          template_id: approvedTemplateId,
          variables: ['Asha', 'Noida'],
        });

      expect(response.status).toBe(201);
      expect(response.body.data.status).toBe('sent');
      expect(response.body.data.window_expires_at).toBeNull();

      const message = await db.wa_messages.findUnique({
        where: { id: response.body.data.message_id },
      });
      expect(message).toMatchObject({
        kind: 'template',
        template_id: approvedTemplateId,
        body: 'Hi Asha, your tutor is Noida.',
        buttons: [
          { type: 'URL', text: 'Open portal', url: 'https://example.com/portal' },
          { type: 'QUICK_REPLY', text: 'Call me' },
        ],
      });

      const conversation = await db.wa_conversations.findUnique({
        where: { id: closedWindowConversationId },
      });
      expect(conversation?.last_inbound_at).toBeNull();
    } finally {
      config.WA_GRAPH_MODE = originalMode;
    }
  });

  it('sends a dynamic URL template from the inbox and snapshots the resolved link', async () => {
    const originalMode = config.WA_GRAPH_MODE;
    config.WA_GRAPH_MODE = 'simulator';

    try {
      const response = await supertest(app)
        .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Origin', origin)
        .send({
          kind: 'template',
          template_id: dynamicUrlTemplateId,
          variables: [],
          button_variables: [{ button_index: 0, value: 'ABC123' }],
        });

      expect(response.status).toBe(201);
      expect(response.body.data.status).toBe('sent');

      const message = await db.wa_messages.findUnique({
        where: { id: response.body.data.message_id },
      });
      expect(message).toMatchObject({
        kind: 'template',
        template_id: dynamicUrlTemplateId,
        body: 'Open your booking.',
        buttons: [{ type: 'URL', text: 'Open', url: 'https://example.com/bookings/ABC123' }],
      });
    } finally {
      config.WA_GRAPH_MODE = originalMode;
    }
  });

  it('rejects draft, media, mismatched, suppressed and frequency-capped sends', async () => {
    const draft = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'template', template_id: draftTemplateId, variables: [] });
    expect(draft.status).toBe(409);
    expect(draft.body.error.code).toBe('TEMPLATE_NOT_APPROVED');

    const media = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'template', template_id: mediaTemplateId, variables: [] });
    expect(media.status).toBe(400);
    expect(media.body.error.code).toBe('MEDIA_TEMPLATE_UNSUPPORTED');

    const dynamicUrl = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'template', template_id: dynamicUrlTemplateId, variables: [] });
    expect(dynamicUrl.status).toBe(409);
    expect(dynamicUrl.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const dynamicStaticTarget = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({
        kind: 'template',
        template_id: dynamicUrlTemplateId,
        variables: [],
        button_variables: [{ button_index: 1, value: 'ABC123' }],
      });
    expect(dynamicStaticTarget.status).toBe(409);
    expect(dynamicStaticTarget.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const dynamicWhitespace = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({
        kind: 'template',
        template_id: dynamicUrlTemplateId,
        variables: [],
        button_variables: [{ button_index: 0, value: 'ABC 123' }],
      });
    expect(dynamicWhitespace.status).toBe(400);
    expect(dynamicWhitespace.body.error.code).toBe('VALIDATION_ERROR');

    const variables = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${closedWindowConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'template', template_id: approvedTemplateId, variables: ['Asha'] });
    expect(variables.status).toBe(409);
    expect(variables.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const suppressed = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${suppressedConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'text', body: 'Hello again' });
    expect(suppressed.status).toBe(409);
    expect(suppressed.body.error.code).toBe('CONTACT_SUPPRESSED');

    const capped = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${cappedConversationId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ kind: 'template', template_id: marketingTemplateId, variables: [] });
    expect(capped.status).toBe(409);
    expect(capped.body.error.code).toBe('FREQUENCY_CAP_EXCEEDED');
  });

  it('blocks manual sends while the number quality is not GREEN', async () => {
    await db.wa_number_health.create({
      data: {
        phone_number_id: 'pn_send',
        quality_rating: 'YELLOW',
        is_send_blocked: true,
        blocked_reason: 'Quality dropped to YELLOW.',
      },
    });

    try {
      const response = await supertest(app)
        .post(`/v1/admin/whatsapp/conversations/${openConversationId}/messages`)
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Origin', origin)
        .send({ kind: 'text', body: 'Should be blocked' });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('SEND_BLOCKED');
    } finally {
      await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_send' } });
    }
  });

  it('reports Meta failures without persisting a message', async () => {
    const failingSender: WhatsappSender = {
      sendTemplate: async () => {
        throw new GraphRequestError('Invalid parameter', { status: 400, code: 131026 });
      },
      sendText: async () => {
        throw new GraphRequestError('Invalid parameter', { status: 400, code: 131026 });
      },
    };
    const before = await db.wa_messages.count({ where: { conversation_id: openConversationId } });

    await expect(
      sendWhatsappConversationMessage(
        db,
        openConversationId,
        { kind: 'text', body: 'This will fail' },
        { sender: failingSender },
      ),
    ).rejects.toMatchObject({
      code: 'META_SEND_FAILED',
      message: expect.stringContaining('131026'),
    });

    const after = await db.wa_messages.count({ where: { conversation_id: openConversationId } });
    expect(after).toBe(before);
  });

  it('adds an internal note and returns it in the thread', async () => {
    const response = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/notes`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ body: 'Customer prefers evening calls.' });

    expect(response.status).toBe(201);
    expect(response.body.data.note_id).toEqual(expect.any(String));
    expect(response.body.data.created_at).toEqual(expect.any(String));

    const thread = await supertest(app)
      .get(`/v1/admin/whatsapp/conversations/${openConversationId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin);

    expect(thread.status).toBe(200);
    expect(thread.body.data.notes[0]).toMatchObject({
      note_id: response.body.data.note_id,
      body: 'Customer prefers evening calls.',
      author: 'admin',
    });
    expect(thread.body.data.messages).not.toContainEqual(
      expect.objectContaining({ body: 'Customer prefers evening calls.' }),
    );

    const empty = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/notes`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ body: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await supertest(app)
      .post('/v1/admin/whatsapp/conversations/00000000-0000-4000-8000-000000000000/notes')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ body: 'No conversation' });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('CONVERSATION_NOT_FOUND');
  });

  it('deletes an internal note and rejects a second delete', async () => {
    const created = await supertest(app)
      .post(`/v1/admin/whatsapp/conversations/${openConversationId}/notes`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin)
      .send({ body: 'Remove this note after the callback.' });

    expect(created.status).toBe(201);

    const noteId = created.body.data.note_id as string;
    const deleted = await supertest(app)
      .delete(`/v1/admin/whatsapp/conversations/${openConversationId}/notes/${noteId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin);

    expect(deleted.status).toBe(204);

    const thread = await supertest(app)
      .get(`/v1/admin/whatsapp/conversations/${openConversationId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin);

    expect(thread.status).toBe(200);
    expect(thread.body.data.notes).not.toContainEqual(expect.objectContaining({ note_id: noteId }));

    const again = await supertest(app)
      .delete(`/v1/admin/whatsapp/conversations/${openConversationId}/notes/${noteId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin);

    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('NOTE_NOT_FOUND');
  });

  it('retries a failed inbound media download and stores it', async () => {
    const message = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-${Date.now()}`,
        mime_type: 'image/jpeg',
        file_name: 'photo.jpg',
        download_status: 'failed',
        sent_at: new Date(),
      },
    });
    let storedKey = '';
    let storedBytes = 0;
    let storedType: string | null = null;

    const result = await retryWhatsappConversationMedia(db, openConversationId, message.id, {
      fetchMedia: async () => ({
        bytes: new Uint8Array([1, 2, 3]),
        contentType: 'image/jpeg',
      }),
      storeMedia: async (key, bytes, contentType) => {
        storedKey = key;
        storedBytes = bytes.byteLength;
        storedType = contentType;
      },
    });

    expect(result).toEqual({ download_status: 'stored' });
    expect(storedKey).toBe(`wa/inbound/00000000-0000-4000-8000-000000000001/${openConversationId}/${message.id}`);
    expect(storedBytes).toBe(3);
    expect(storedType).toBe('image/jpeg');

    const stored = await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } });
    expect(stored).toMatchObject({
      download_status: 'stored',
      storage_key: `wa/inbound/00000000-0000-4000-8000-000000000001/${openConversationId}/${message.id}`,
      mime_type: 'image/jpeg',
    });

    const idempotent = await retryWhatsappConversationMedia(db, openConversationId, message.id, {
      fetchMedia: async () => {
        throw new Error('Stored media should not be downloaded again.');
      },
    });
    expect(idempotent).toEqual({ download_status: 'stored' });

    const expired = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-expired-${Date.now()}`,
        download_status: 'failed',
        sent_at: new Date(),
      },
    });

    await expect(
      retryWhatsappConversationMedia(db, openConversationId, expired.id, {
        fetchMedia: async () => {
          throw new GraphRequestError('Media not found.', { status: 404 });
        },
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_EXPIRED' });

    const expiredRow = await db.wa_messages.findUniqueOrThrow({ where: { id: expired.id } });
    expect(expiredRow.download_status).toBe('expired');

    const missing = await supertest(app)
      .post(
        `/v1/admin/whatsapp/conversations/${openConversationId}/media/00000000-0000-4000-8000-000000000000/retry`,
      )
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Origin', origin);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('MESSAGE_NOT_FOUND');
  });

  it('retries pending inbound media with the media fetch job', async () => {
    const message = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-job-${Date.now()}`,
        mime_type: 'image/jpeg',
        download_status: 'pending',
        sent_at: new Date(Date.now() - 10 * 1000),
      },
    });

    let fetchCount = 0;
    const first = await fetchPendingInboundMedia(db, {
      fetchMedia: async () => {
        fetchCount += 1;
        if (fetchCount === 1) {
          throw new GraphRequestError('Meta is unavailable.', { status: 500 });
        }
        return { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/jpeg' };
      },
      storeMedia: async () => undefined,
    });

    expect(first).toMatchObject({ processed: 1, retried: 1, stored: 0 });

    const retried = await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } });
    expect(retried).toMatchObject({
      download_status: 'pending',
      download_attempts: 1,
    });

    const second = await fetchPendingInboundMedia(db, {
      fetchMedia: async () => ({
        bytes: new Uint8Array([1, 2, 3]),
        contentType: 'image/jpeg',
      }),
      storeMedia: async () => undefined,
    });

    expect(second).toMatchObject({ processed: 1, stored: 1, retried: 0 });

    const stored = await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } });
    expect(stored).toMatchObject({
      download_status: 'stored',
      download_attempts: 1,
      storage_key: `wa/inbound/00000000-0000-4000-8000-000000000001/${openConversationId}/${message.id}`,
    });
  });

  it('marks media failed after three attempts and expires Meta 404s', async () => {
    const transient = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-job-fail-${Date.now()}`,
        download_status: 'pending',
        download_attempts: 2,
        sent_at: new Date(Date.now() - 10 * 1000),
      },
    });
    const expired = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-job-expired-${Date.now()}`,
        download_status: 'pending',
        sent_at: new Date(Date.now() - 10 * 1000),
      },
    });
    const tooLarge = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'document',
        media_id: `media-job-large-${Date.now()}`,
        download_status: 'pending',
        sent_at: new Date(Date.now() - 10 * 1000),
      },
    });

    const result = await fetchPendingInboundMedia(db, {
      fetchMedia: async (mediaId) => {
        if (mediaId === transient.media_id) {
          throw new GraphRequestError('Meta is unavailable.', { status: 500 });
        }
        if (mediaId === expired.media_id) {
          throw new GraphRequestError('Media not found.', { status: 404 });
        }
        throw new GraphRequestError('Media is larger than 16 MB.', {
          status: 422,
          code: 'MEDIA_TOO_LARGE',
        });
      },
      storeMedia: async () => undefined,
    });

    expect(result).toMatchObject({ processed: 3, failed: 2, expired: 1 });

    const failedRow = await db.wa_messages.findUniqueOrThrow({ where: { id: transient.id } });
    expect(failedRow).toMatchObject({
      download_status: 'failed',
      download_attempts: 3,
    });

    const expiredRow = await db.wa_messages.findUniqueOrThrow({ where: { id: expired.id } });
    expect(expiredRow).toMatchObject({
      download_status: 'expired',
      storage_key: null,
    });

    const largeRow = await db.wa_messages.findUniqueOrThrow({ where: { id: tooLarge.id } });
    expect(largeRow).toMatchObject({
      download_status: 'failed',
      download_error_code: 'MEDIA_TOO_LARGE',
    });
  });

  it('leaves media newer than five seconds pending for the next tick', async () => {
    const message = await db.wa_messages.create({
      data: {
        conversation_id: openConversationId,
        direction: 'inbound',
        kind: 'image',
        media_id: `media-job-recent-${Date.now()}`,
        download_status: 'pending',
        sent_at: new Date(),
      },
    });

    const result = await fetchPendingInboundMedia(db, {
      fetchMedia: async () => {
        throw new Error('Recent media should not be fetched yet.');
      },
    });

    expect(result.processed).toBe(0);
    const row = await db.wa_messages.findUniqueOrThrow({ where: { id: message.id } });
    expect(row.download_status).toBe('pending');
  });

  it('returns CONVERSATION_NOT_FOUND for an unknown thread', async () => {
    const response = await supertest(app)
      .get('/v1/admin/whatsapp/conversations/00000000-0000-4000-8000-000000000000')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    expect(response.body.error.code).toBe('CONVERSATION_NOT_FOUND');
  });
});

describe.runIf(dbEnabled)('WhatsApp campaign API', () => {
  const tag = `${campaignPrefix}_audience`;
  const pastedTag = `${campaignPrefix}_pasted`;
  const phones: string[] = [];
  let templateId: string;
  let mediaTemplateId: string;
  let campaignId: string;
  let eligibleContactId: string;

  function nextCampaignPhone(offset: number): string {
    const phone = phoneFrom(200 + offset);
    phones.push(phone);
    importedPhones.add(phone);
    return phone;
  }

  function createCampaign(body: Record<string, unknown>) {
    return supertest(app)
      .post('/v1/admin/whatsapp/campaigns')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send(body);
  }

  beforeAll(async () => {
    registryTags.add(tag);
    registryTags.add(pastedTag);
    await db.wa_tags.createMany({
      data: [{ tag }, { tag: pastedTag }],
      skipDuplicates: true,
    });
    await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        whatsapp_phone_number_id: 'pn_campaign',
        whatsapp_access_token: 'token-campaign',
        whatsapp_app_secret: 'campaign-secret',
        whatsapp_verify_token: 'campaign-verify',
        send_rate_per_second: 80,
        send_burst: 80,
        drip_interval_ms: 1000,
      })
      .expect(200);

    const template = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_campaign_api`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        body: 'Hi {{1}}, your city is {{2}}.',
        variable_count: 2,
        buttons: [
          { type: 'URL', text: 'Open', url: 'https://example.com/{{1}}' },
          { type: 'URL', text: 'Site', url: 'https://example.com/static' },
          { type: 'QUICK_REPLY', text: 'Help' },
        ],
      },
    });
    templateId = template.id;

    const media = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: `${templatePrefix}_campaign_media`,
        language: 'en_US',
        category: 'MARKETING',
        status: 'approved',
        approved_at: new Date(),
        header: { type: 'image' },
        body: 'Media template.',
        variable_count: 0,
        buttons: [],
      },
    });
    mediaTemplateId = media.id;

    const eligiblePhone = nextCampaignPhone(0);
    const eligible = await db.wa_contacts.create({
      data: {
        audience_id: defaultAudienceId,
        phone_e164: eligiblePhone,
        full_name: 'Campaign Eligible',
        city: 'Noida',
        tags: [tag],
        attributes: { plan: 'gold' },
        opt_in: true,
        opt_in_source: 'manual',
      },
    });
    eligibleContactId = eligible.id;

    await db.wa_contacts.createMany({
      data: [
        {
          audience_id: defaultAudienceId,
          phone_e164: nextCampaignPhone(1),
          full_name: 'Campaign Non Opt In',
          tags: [tag],
          opt_in: false,
          opt_in_source: 'manual',
        },
        {
          audience_id: defaultAudienceId,
          phone_e164: nextCampaignPhone(2),
          full_name: 'Campaign Suppressed',
          tags: [tag],
          opt_in: true,
          is_suppressed: true,
          suppression_reason: 'opt_out',
        },
        {
          audience_id: defaultAudienceId,
          phone_e164: nextCampaignPhone(3),
          full_name: 'Campaign Capped',
          tags: [tag],
          opt_in: true,
          last_marketing_sent_at: new Date(),
        },
        {
          audience_id: defaultAudienceId,
          phone_e164: nextCampaignPhone(4),
          full_name: 'Campaign Ignored',
          tags: [tag],
          opt_in: true,
          unanswered_marketing_count: 5,
        },
      ],
    });
  });

  afterAll(async () => {
    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
  });

  it('previews audience counts without writing a campaign', async () => {
    const before = await db.wa_campaigns.count({
      where: { name: { startsWith: `${campaignPrefix}_api` } },
    });
    const response = await supertest(app)
      .post('/v1/admin/whatsapp/campaigns/preview')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        template_id: templateId,
        audience: { type: 'tag', tag },
        include_non_opt_in: false,
      })
      .expect(200);

    expect(response.body.data.audience_preview).toEqual({
      total: 5,
      suppressed_excluded: 1,
      frequency_capped: 1,
      ignored_excluded: 1,
      non_opt_in: 1,
    });
    expect(
      await db.wa_campaigns.count({
        where: { name: { startsWith: `${campaignPrefix}_api` } },
      }),
    ).toBe(before);
  });

  it('rejects starting a campaign from an approved version when a newer version is pending', async () => {
    const approved = await db.wa_templates.findUniqueOrThrow({ where: { id: templateId } });
    const pending = await db.wa_templates.create({
      data: {
        audience_id: defaultAudienceId,
        name: approved.name,
        language: approved.language,
        category: approved.category,
        status: 'pending',
        version: approved.version + 1,
        body: 'Newer content waiting for Meta review.',
        meta_template_id: `meta_campaign_pending_${approved.name}`,
        submitted_at: new Date(),
      },
    });

    try {
      const blocked = await supertest(app)
        .post('/v1/admin/whatsapp/campaigns/preview')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          template_id: templateId,
          audience: { type: 'tag', tag },
          include_non_opt_in: false,
        })
        .expect(409);

      expect(blocked.body.error.code).toBe('TEMPLATE_NOT_APPROVED');
      expect(blocked.body.error.message).toContain('waiting for Meta review');
    } finally {
      await db.wa_templates.delete({ where: { id: pending.id } });
    }
  });

  it('counts non-opt-in only among contacts that pass the other exclusions', async () => {
    const nonOptTag = `${tag}_nonopt_preview`;
    const phonesToAdd = [
      nextCampaignPhone(20),
      nextCampaignPhone(21),
      nextCampaignPhone(22),
    ];

    try {
      await db.wa_contacts.createMany({
        data: [
          {
            audience_id: defaultAudienceId,
            phone_e164: phonesToAdd[0]!,
            full_name: 'Suppressed Non Opt In',
            tags: [nonOptTag],
            opt_in: false,
            is_suppressed: true,
            suppression_reason: 'opt_out',
          },
          {
            audience_id: defaultAudienceId,
            phone_e164: phonesToAdd[1]!,
            full_name: 'Sendable Non Opt In',
            tags: [nonOptTag],
            opt_in: false,
          },
          {
            audience_id: defaultAudienceId,
            phone_e164: phonesToAdd[2]!,
            full_name: 'Ignored Non Opt In',
            tags: [nonOptTag],
            opt_in: false,
            unanswered_marketing_count: 5,
          },
        ],
      });

      const response = await supertest(app)
        .post('/v1/admin/whatsapp/campaigns/preview')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          template_id: templateId,
          audience: { type: 'tag', tag: nonOptTag },
          include_non_opt_in: false,
        })
        .expect(200);

      expect(response.body.data.audience_preview).toEqual({
        total: 3,
        suppressed_excluded: 1,
        frequency_capped: 0,
        ignored_excluded: 1,
        non_opt_in: 1,
      });
    } finally {
      await db.wa_contacts.deleteMany({ where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: phonesToAdd } } });
    }
  });

  it('creates a campaign, snapshots recipients and maps body and URL variables', async () => {
    const response = await createCampaign({
      name: `${campaignPrefix}_api_main`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 0, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(201);

    campaignId = response.body.data.campaign_id as string;

    expect(response.body.data).toMatchObject({
      status: 'draft',
      template_name: `${templatePrefix}_campaign_api`,
      language: 'en_US',
      waiting_reason: null,
      audience: { type: 'tag', tag },
      include_non_opt_in: true,
      audience_preview: {
        total: 5,
        suppressed_excluded: 1,
        frequency_capped: 1,
        ignored_excluded: 1,
        non_opt_in: 1,
      },
      totals: { queued: 2, sent: 0, failed: 0, replied: 0 },
    });

    const recipients = await db.wa_campaign_recipients.findMany({
      where: { campaign_id: campaignId },
      orderBy: { phone_e164: 'asc' },
    });

    expect(recipients).toHaveLength(2);
    expect(recipients.some((row) => row.contact_id === eligibleContactId)).toBe(true);
    expect(recipients.find((row) => row.contact_id === eligibleContactId)?.variables).toEqual({
      body: ['Asha', 'Noida'],
      button: [{ button_index: 0, value: 'A123' }],
    });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaignId } })).toMatchObject({
      status: 'draft',
      audience_total: 5,
      suppressed_excluded: 1,
      frequency_capped_excluded: 1,
      ignored_excluded: 1,
      non_opt_in_included: 1,
    });
  });

  it('lists, reads and exports campaign recipients', async () => {
    const list = await supertest(app)
      .get('/v1/admin/whatsapp/campaigns?status=draft&limit=200')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const listed = (list.body.data.items as Array<{ campaign_id: string; status: string }>).find(
      (item) => item.campaign_id === campaignId,
    );

    expect(listed).toMatchObject({ status: 'draft' });

    const searched = await supertest(app)
      .get(
        `/v1/admin/whatsapp/campaigns?limit=200&q=${encodeURIComponent(
          `${campaignPrefix}_API_MAIN`,
        )}`,
      )
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(searched.body.data.items).toEqual([
      expect.objectContaining({ campaign_id: campaignId }),
    ]);

    const noMatch = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns?limit=200&q=${campaignPrefix}_missing`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(noMatch.body.data.items).toEqual([]);
    expect(noMatch.body.data.pagination.total).toBe(0);

    const detail = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(detail.body.data).toMatchObject({
      campaign_id: campaignId,
      status: 'draft',
      retry_count: 0,
      audience: { type: 'tag', tag },
      include_non_opt_in: true,
    });

    expect(detail.body.data.webhook_events_received).toBe(false);

    await db.wa_webhook_events.deleteMany({ where: { event_key: `${campaignPrefix}:detail` } });
    await db.wa_webhook_events.create({
      data: { event_key: `${campaignPrefix}:detail`, event_type: 'status' },
    });

    const detailWithUnrelatedEvent = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(detailWithUnrelatedEvent.body.data.webhook_events_received).toBe(false);

    await db.wa_webhook_events.deleteMany({ where: { event_key: `${campaignPrefix}:detail` } });

    const recipientRow = await db.wa_campaign_recipients.findFirstOrThrow({
      where: { campaign_id: campaignId },
    });

    await db.wa_campaign_recipients.update({
      where: { id: recipientRow.id },
      data: { status: 'sent', status_rank: 1, wamid: `${campaignPrefix}:detail-wamid` },
    });

    const detailWithSent = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(detailWithSent.body.data.webhook_events_received).toBe(false);

    await db.wa_campaign_recipients.update({
      where: { id: recipientRow.id },
      data: { status: 'delivered', status_rank: 2 },
    });

    const detailWithDelivery = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(detailWithDelivery.body.data.webhook_events_received).toBe(true);

    await db.wa_campaign_recipients.update({
      where: { id: recipientRow.id },
      data: {
        status: recipientRow.status,
        status_rank: recipientRow.status_rank,
        wamid: recipientRow.wamid,
      },
    });

    expect(listed).not.toHaveProperty('audience');
    expect(listed).not.toHaveProperty('include_non_opt_in');
    expect(listed).not.toHaveProperty('webhook_events_received');

    const recipients = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}/recipients?limit=200`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(recipients.body.data.items).toHaveLength(2);
    expect(recipients.body.data.pagination.total).toBe(2);

    const replied = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}/recipients?replied=true&limit=200`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(replied.body.data.items).toEqual([]);

    const notReplied = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}/recipients?replied=false&limit=200`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(notReplied.body.data.pagination.total).toBe(2);

    const csv = await supertest(app)
      .get(`/v1/admin/whatsapp/campaigns/${campaignId}/recipients?format=csv`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200)
      .expect('Content-Type', /text\/csv/);

    expect(csv.text.split('\n')[0]).toBe(
      'phone_e164,full_name,status,replied,error_code,error_message,sent_at,status_at',
    );
    expect(csv.text).toContain('Campaign Eligible');
  });

  it('requires opt-in acknowledgement and rejects invalid mappings or media templates', async () => {
    const nonOptIn = await createCampaign({
      name: `${campaignPrefix}_api_no_ack`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 0, value: 'A123' }],
    }).expect(400);
    expect(nonOptIn.body.error.code).toBe('NON_OPT_IN_NOT_ACKNOWLEDGED');

    const missingButton = await createCampaign({
      name: `${campaignPrefix}_api_missing_button`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      include_non_opt_in: true,
    }).expect(409);
    expect(missingButton.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const staticButton = await createCampaign({
      name: `${campaignPrefix}_api_static_button`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 1, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(409);
    expect(staticButton.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const nonUrlButton = await createCampaign({
      name: `${campaignPrefix}_api_non_url_button`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 2, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(409);
    expect(nonUrlButton.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const outOfRangeButton = await createCampaign({
      name: `${campaignPrefix}_api_out_of_range_button`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 9, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(409);
    expect(outOfRangeButton.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const missingField = await createCampaign({
      name: `${campaignPrefix}_api_missing_field`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'not_present' },
      ],
      button_variables: [{ button_index: 0, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(409);
    expect(missingField.body.error.code).toBe('TEMPLATE_VARIABLES_MISMATCH');

    const media = await createCampaign({
      name: `${campaignPrefix}_api_media`,
      template_id: mediaTemplateId,
      audience: { type: 'tag', tag },
      variables: [],
      include_non_opt_in: true,
    }).expect(400);
    expect(media.body.error.code).toBe('MEDIA_TEMPLATE_UNSUPPORTED');
  });

  it('creates pasted-number contacts opted in with the pasted tag', async () => {
    const first = nextCampaignPhone(10);
    const second = nextCampaignPhone(11);
    const response = await createCampaign({
      name: `${campaignPrefix}_api_phones`,
      template_id: templateId,
      audience: { type: 'phones', phones: [first, second, first], tag: pastedTag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'fixed', value: 'Delhi' },
      ],
      button_variables: [{ button_index: 0, value: 'P999' }],
    }).expect(201);

    expect(response.body.data.audience_preview.total).toBe(2);

    const contacts = await db.wa_contacts.findMany({
      where: { account_id: DEFAULT_WHATSAPP_ACCOUNT_ID, phone_e164: { in: [first, second] } },
    });

    expect(contacts).toHaveLength(2);
    expect(contacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          opt_in: true,
          opt_in_source: 'manual',
          tags: [pastedTag],
        }),
      ]),
    );
    expect(
      await db.wa_campaign_recipients.count({
        where: { campaign_id: response.body.data.campaign_id as string },
      }),
    ).toBe(2);
  });

  it('blocks creation while number health is not GREEN', async () => {
    await db.wa_number_health.create({
      data: {
        phone_number_id: 'pn_campaign',
        quality_rating: 'YELLOW',
        is_send_blocked: true,
        blocked_reason: 'quality_rating_YELLOW',
      },
    });

    const blocked = await createCampaign({
      name: `${campaignPrefix}_api_blocked`,
      template_id: templateId,
      audience: { type: 'tag', tag },
      variables: [
        { position: 1, source: 'fixed', value: 'Asha' },
        { position: 2, source: 'field', field: 'city' },
      ],
      button_variables: [{ button_index: 0, value: 'A123' }],
      include_non_opt_in: true,
    }).expect(409);

    expect(blocked.body.error.code).toBe('SEND_BLOCKED');

    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
  });

  it('schedules, reschedules, unschedules, pauses, resumes, retries once and cancels', async () => {
    const firstSchedule = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const started = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'start', scheduled_at: firstSchedule })
      .expect(200);

    expect(started.body.data).toMatchObject({
      status: 'scheduled',
      scheduled_at: firstSchedule,
      waiting_reason: null,
    });

    const secondSchedule = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const rescheduled = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'reschedule', scheduled_at: secondSchedule })
      .expect(200);

    expect(rescheduled.body.data.scheduled_at).toBe(secondSchedule);

    await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'unschedule' })
      .expect(200)
      .expect((response) => {
        expect(response.body.data.status).toBe('draft');
        expect(response.body.data.scheduled_at).toBeNull();
      });

    const invalidResume = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'resume' })
      .expect(409);
    expect(invalidResume.body.error.code).toBe('CAMPAIGN_INVALID_TRANSITION');

    await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'start', scheduled_at: firstSchedule })
      .expect(200);

    await db.wa_campaigns.update({
      where: { id: campaignId },
      data: { status: 'running', scheduled_at: null, started_at: new Date() },
    });

    const paused = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'pause' })
      .expect(200);
    expect(paused.body.data).toMatchObject({
      status: 'paused',
      paused_reason: 'operator',
    });

    const resumed = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'resume' })
      .expect(200);
    expect(resumed.body.data).toMatchObject({
      status: 'running',
      paused_reason: null,
      paused_at: null,
    });

    const recipient = await db.wa_campaign_recipients.findFirstOrThrow({
      where: { campaign_id: campaignId, status: 'queued' },
    });
    await db.wa_campaign_recipients.update({
      where: { id: recipient.id },
      data: {
        status: 'failed',
        status_rank: 4,
        attempts: 2,
        error_code: '131026',
        error_message: 'Recipient cannot receive messages.',
      },
    });

    const retried = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'retry_failed' })
      .expect(200);

    expect(retried.body.data.totals).toMatchObject({ queued: 2, failed: 0 });
    expect(retried.body.data).toMatchObject({ retry_count: 1 });
    expect(
      await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: recipient.id } }),
    ).toMatchObject({
      status: 'queued',
      status_rank: 0,
      attempts: 0,
      retry_count: 1,
      error_code: null,
    });
    expect(await db.wa_campaigns.findUniqueOrThrow({ where: { id: campaignId } })).toMatchObject({
      retry_count: 1,
    });

    const retryAgain = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'retry_failed' })
      .expect(409);
    expect(retryAgain.body.error.code).toBe('CAMPAIGN_RETRY_EXHAUSTED');

    const cancelled = await supertest(app)
      .post(`/v1/admin/whatsapp/campaigns/${campaignId}/action`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ action: 'cancel' })
      .expect(200);

    expect(cancelled.body.data).toMatchObject({
      status: 'cancelled',
      totals: { queued: 0, cancelled: 2 },
    });
    expect(
      await db.wa_campaign_recipients.count({
        where: {
          campaign_id: campaignId,
          status: 'cancelled',
          error_code: 'CAMPAIGN_CANCELLED',
        },
      }),
    ).toBe(2);
  });

  it('retries failed recipients on completed and failed campaigns once', async () => {
    const template = await db.wa_templates.findUniqueOrThrow({ where: { id: templateId } });
    const phonesForRetry = [nextCampaignPhone(30), nextCampaignPhone(31), nextCampaignPhone(32)];
    const contacts = await Promise.all(
      phonesForRetry.map((phone, index) =>
        db.wa_contacts.create({
          data: { audience_id: defaultAudienceId, phone_e164: phone, full_name: `Finished Retry ${index + 1}` },
        }),
      ),
    );
    const createCampaign = (name: string, status: 'completed' | 'failed') =>
      db.wa_campaigns.create({
        data: {
          audience_id: defaultAudienceId,
          name: `${campaignPrefix}_${name}`,
          template_id: template.id,
          template_name: template.name,
          language: template.language,
          variable_mapping: [],
          audience: {},
          status,
          started_at: new Date(),
          completed_at: new Date(),
        },
      });
    const completedCampaign = await createCampaign('retry_completed', 'completed');
    const failedCampaign = await createCampaign('retry_failed', 'failed');
    const deliveredWamid = `wamid.retry.delivered.${Date.now()}`;
    const failedWamid = `wamid.retry.failed.${Date.now()}`;
    const allFailedWamid = `wamid.retry.all_failed.${Date.now()}`;

    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
    await db.wa_number_health.create({
      data: {
        phone_number_id: 'pn_campaign',
        quality_rating: 'GREEN',
        messaging_limit_tier: 'TIER_UNLIMITED',
        is_send_blocked: false,
        checked_at: new Date(),
      },
    });

    try {
      const delivered = await db.wa_campaign_recipients.create({
        data: {
          campaign_id: completedCampaign.id,
          contact_id: contacts[0]!.id,
          phone_e164: phonesForRetry[0]!,
          variables: { body: [], button: [] },
          status: 'delivered',
          status_rank: 2,
          wamid: deliveredWamid,
          attempts: 1,
        },
      });
      const failed = await db.wa_campaign_recipients.create({
        data: {
          campaign_id: completedCampaign.id,
          contact_id: contacts[1]!.id,
          phone_e164: phonesForRetry[1]!,
          variables: { body: [], button: [] },
          status: 'failed',
          status_rank: 4,
          wamid: failedWamid,
          error_code: '131026',
          error_message: 'Undeliverable',
          attempts: 1,
        },
      });
      const allFailed = await db.wa_campaign_recipients.create({
        data: {
          campaign_id: failedCampaign.id,
          contact_id: contacts[2]!.id,
          phone_e164: phonesForRetry[2]!,
          variables: { body: [], button: [] },
          status: 'failed',
          status_rank: 4,
          wamid: allFailedWamid,
          error_code: '131026',
          error_message: 'Undeliverable',
          attempts: 1,
        },
      });

      const retried = await supertest(app)
        .post(`/v1/admin/whatsapp/campaigns/${completedCampaign.id}/action`)
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'retry_failed' })
        .expect(200);

      expect(retried.body.data).toMatchObject({ status: 'running', retry_count: 1 });
      expect(retried.body.data.completed_at).toBeNull();
      expect(
        await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: delivered.id } }),
      ).toMatchObject({ status: 'delivered', status_rank: 2, wamid: deliveredWamid });
      expect(
        await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: failed.id } }),
      ).toMatchObject({
        status: 'queued',
        status_rank: 0,
        wamid: null,
        sent_at: null,
        error_code: null,
        retry_count: 1,
      });

      const retryAgain = await supertest(app)
        .post(`/v1/admin/whatsapp/campaigns/${completedCampaign.id}/action`)
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'retry_failed' })
        .expect(409);
      expect(retryAgain.body.error.code).toBe('CAMPAIGN_RETRY_EXHAUSTED');

      const retriedFailed = await supertest(app)
        .post(`/v1/admin/whatsapp/campaigns/${failedCampaign.id}/action`)
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ action: 'retry_failed' })
        .expect(200);

      expect(retriedFailed.body.data).toMatchObject({ status: 'running', retry_count: 1 });
      expect(retriedFailed.body.data.completed_at).toBeNull();
      expect(
        await db.wa_campaign_recipients.findUniqueOrThrow({ where: { id: allFailed.id } }),
      ).toMatchObject({ status: 'queued', status_rank: 0, wamid: null, retry_count: 1 });
    } finally {
      await db.wa_campaigns.deleteMany({
        where: { id: { in: [completedCampaign.id, failedCampaign.id] } },
      });
      await db.wa_contacts.deleteMany({ where: { id: { in: contacts.map((row) => row.id) } } });
      await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
    }
  });

  it('returns summary and number health, including a manual sync', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            quality_rating: 'GREEN',
            messaging_limit_tier: 'TIER_1K',
            throughput: 80,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    vi.stubGlobal('fetch', fetchMock);

    try {
      const synced = await supertest(app)
        .post('/v1/admin/whatsapp/number-health/sync')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(synced.body.data).toMatchObject({
        quality_rating: 'GREEN',
        messaging_limit_tier: 'TIER_1K',
        throughput: 80,
        is_send_blocked: false,
        health_stale: false,
      });
      expect(synced.body.data.checks).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }

    const health = await supertest(app)
      .get('/v1/admin/whatsapp/number-health')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(health.body.data).toMatchObject({
      quality_rating: 'GREEN',
      health_stale: false,
    });

    const summary = await supertest(app)
      .get('/v1/admin/whatsapp/summary')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(summary.body.data).toMatchObject({
      quality_rating: 'GREEN',
      messaging_limit_tier: 'TIER_1K',
      is_send_blocked: false,
      health_stale: false,
      stale: expect.any(Boolean),
    });
    expect(summary.body.data.daily_cap).toEqual(expect.any(Number));
    expect(summary.body.data.usage_percent).toEqual(expect.any(Number));
  });

  it('reads the portfolio messaging limit field on Graph v24 and newer', async () => {
    await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
    await supertest(app)
      .put('/v1/admin/whatsapp/settings')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ meta_graph_version: 'v27.0' })
      .expect(200);

    const fetchMock = vi.fn(async (input: string) => {
      const url = new URL(input);
      expect(url.searchParams.get('fields')).toBe(
        'quality_rating,whatsapp_business_manager_messaging_limit,throughput',
      );

      return new Response(
        JSON.stringify({
          quality_rating: 'GREEN',
          whatsapp_business_manager_messaging_limit: 'TIER_2K',
          messaging_limit_tier: null,
          throughput: 80,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    try {
      const synced = await supertest(app)
        .post('/v1/admin/whatsapp/number-health/sync')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(synced.body.data).toMatchObject({
        quality_rating: 'GREEN',
        messaging_limit_tier: 'TIER_2K',
        throughput: 80,
        is_send_blocked: false,
        health_stale: false,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const health = await supertest(app)
        .get('/v1/admin/whatsapp/number-health')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(health.body.data).toMatchObject({
        quality_rating: 'GREEN',
        messaging_limit_tier: 'TIER_2K',
      });

      const summary = await supertest(app)
        .get('/v1/admin/whatsapp/summary')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(summary.body.data).toMatchObject({
        quality_rating: 'GREEN',
        messaging_limit_tier: 'TIER_2K',
      });
    } finally {
      vi.unstubAllGlobals();
      await supertest(app)
        .put('/v1/admin/whatsapp/settings')
        .set('Origin', origin)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ meta_graph_version: 'v23.0' })
        .expect(200);
      await db.wa_number_health.deleteMany({ where: { phone_number_id: 'pn_campaign' } });
    }
  });
});
