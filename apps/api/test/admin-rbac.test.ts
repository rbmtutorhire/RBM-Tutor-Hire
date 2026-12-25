import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';
import { assignAdminOwnerByEmail, ensureAdminOwner } from '../src/services/admin-owner.js';
import { bootstrapFirstAdmin } from '../src/services/auth.js';
import { redactAuditData } from '../src/services/audit.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const passwordHashPromise = hashPassword('correct horse battery staple');
const testStartedAt = new Date();

let db: Db;
let counter = 0;
let owner: { userId: string; email: string; token: string };
let builtinAdminRoleId: string;
const createdUserIds = new Set<string>();
const createdRoleIds = new Set<string>();
const createdTeacherIds = new Set<string>();
const createdSchoolIds = new Set<string>();
const createdRequirementIds = new Set<string>();
const createdCandidateIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `rbac.${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return `9${String(Date.now()).slice(-6)}${String(counter % 1_000).padStart(3, '0')}`;
}

function uniqueName(prefix: string): string {
  counter += 1;
  return `${prefix} ${Date.now()} ${counter}`;
}

function sourceIp(): string {
  return `198.18.${1 + Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
}

function api() {
  return {
    get: (url: string) => supertest(app).get(url).set('X-Forwarded-For', sourceIp()),
    post: (url: string) => supertest(app).post(url).set('X-Forwarded-For', sourceIp()),
    patch: (url: string) => supertest(app).patch(url).set('X-Forwarded-For', sourceIp()),
    delete: (url: string) => supertest(app).delete(url).set('X-Forwarded-For', sourceIp()),
  };
}

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

function rememberUser(userId: string): void {
  createdUserIds.add(userId);
}

async function inviteTokenFor(userId: string): Promise<string> {
  const notification = await db.notification_logs.findFirstOrThrow({
    where: {
      user_id: userId,
      template_key: 'auth_admin_invite',
      status: 'pending',
    },
    orderBy: { created_at: 'desc' },
  });
  const payload = notification.payload as { invite_url?: string };
  const token = new URL(payload.invite_url as string).searchParams.get('token');

  if (token === null) {
    throw new Error('Expected an admin invite token.');
  }

  return token;
}

async function login(email: string, password: string): Promise<string> {
  const response = await api()
    .post('/v1/auth/login')
    .set('Origin', origin)
    .send({ email, password })
    .expect(200);

  return response.body.data.access_token as string;
}

async function createOwner(): Promise<{ userId: string; email: string; token: string }> {
  const email = uniqueEmail('owner');
  const invite = await bootstrapFirstAdmin(email);
  rememberUser(invite.user_id);
  const token = await inviteTokenFor(invite.user_id);
  const password = 'Bootstrap owner passphrase 1!';

  await api()
    .post('/v1/auth/invite/accept')
    .send({
      token,
      password,
      full_name: 'Bootstrap Owner',
      mobile: uniqueMobile(),
    })
    .expect(200);

  return { userId: invite.user_id, email, token: await login(email, password) };
}

async function createDirectAdmin(
  roleId: string,
  label: string,
): Promise<{
  userId: string;
  email: string;
  temporaryPassword: string;
  password: string;
  token: string;
}> {
  const email = uniqueEmail(label.toLowerCase());
  const temporaryPassword = `Temp ${label} passphrase 1!`;
  const response = await api()
    .post('/v1/admin/team/members')
    .set(bearer(owner.token))
    .send({
      mode: 'direct',
      email,
      full_name: `${label} Admin`,
      mobile: uniqueMobile(),
      admin_role_id: roleId,
      temporary_password: temporaryPassword,
    })
    .expect(201);
  const userId = response.body.data.member.user_id as string;
  rememberUser(userId);

  const firstToken = await login(email, temporaryPassword);
  const password = `New ${label} passphrase 2!`;

  await api()
    .post('/v1/auth/change-password')
    .set(bearer(firstToken))
    .send({ current_password: temporaryPassword, new_password: password })
    .expect(200);

  return { userId, email, temporaryPassword, password, token: await login(email, password) };
}

async function createRole(name: string, permissions: string[]): Promise<{ id: string }> {
  const response = await api()
    .post('/v1/admin/roles')
    .set(bearer(owner.token))
    .send({ name, description: 'RBAC test role', permissions })
    .expect(201);
  const id = response.body.data.id as string;
  createdRoleIds.add(id);

  return { id };
}

async function createTeacher(approvalStatus: 'pending' | 'approved'): Promise<{
  id: string;
  userId: string;
  fullName: string;
}> {
  const email = uniqueEmail('teacher');
  const user = await db.users.create({
    data: {
      email,
      mobile: uniqueMobile(),
      role: 'teacher',
      password_hash: await passwordHashPromise,
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
    },
  });
  rememberUser(user.id);
  const fullName = uniqueName('RBAC Teacher');
  const teacher = await db.teachers.create({
    data: {
      user_id: user.id,
      teacher_code: `RBT${Date.now()}${counter}`,
      full_name: fullName,
      approval_status: approvalStatus,
      account_status: 'active',
      submitted_for_review_at: new Date(),
      profile_completed: true,
      is_deleted: false,
      is_banned: false,
      strike_count: 0,
    },
  });
  createdTeacherIds.add(teacher.id);

  return { id: teacher.id, userId: user.id, fullName };
}

async function createSchool(): Promise<{ id: string; userId: string; name: string }> {
  const email = uniqueEmail('school');
  const user = await db.users.create({
    data: {
      email,
      mobile: uniqueMobile(),
      role: 'school',
      password_hash: await passwordHashPromise,
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
    },
  });
  rememberUser(user.id);
  const name = uniqueName('RBAC School');
  const school = await db.schools.create({
    data: {
      user_id: user.id,
      name,
      school_code: `RBS${Date.now()}${counter}`,
      approval_status: 'approved',
      profile_completed: true,
      submitted_at: new Date(),
      is_active: true,
    },
  });
  createdSchoolIds.add(school.id);

  return { id: school.id, userId: user.id, name };
}

async function createRequirement(schoolId: string, title: string): Promise<{ id: string }> {
  const [classRow, subject, district] = await Promise.all([
    db.classes.findFirst({ select: { id: true } }),
    db.subjects.findFirst({ select: { id: true } }),
    db.districts.findFirst({ select: { id: true } }),
  ]);

  if (classRow === null || subject === null || district === null) {
    throw new Error('Seed data missing master rows.');
  }

  const requirement = await db.requirements.create({
    data: {
      school_id: schoolId,
      title,
      subject_id: subject.id,
      class_id: classRow.id,
      district_id: district.id,
      salary_min: 30000,
      salary_max: 40000,
      experience_required: '0-2 years',
      hiring_type: 'Full time',
      number_of_teachers: 2,
      status: 'open',
      source_count: 0,
    },
  });
  createdRequirementIds.add(requirement.id);

  return { id: requirement.id };
}

async function createCandidate(requirementId: string, teacherId: string): Promise<{ id: string }> {
  const row = await db.requirement_teachers.create({
    data: {
      requirement_id: requirementId,
      teacher_id: teacherId,
      status: 'sent',
    },
    select: { id: true },
  });
  createdCandidateIds.add(row.id);

  return row;
}

async function waitForAudit(
  action: string,
  predicate: (row: { entity_id: string | null; summary: string }) => boolean = () => true,
): Promise<{ id: string; entity_id: string | null }> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const row = await db.admin_audit_logs.findFirst({
      where: { action },
      orderBy: { created_at: 'desc' },
    });

    if (row !== null && predicate(row)) {
      return { id: row.id, entity_id: row.entity_id };
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(`Expected audit action ${action} to be recorded.`);
}

describe.runIf(config.DATABASE_URL !== undefined)('admin RBAC, team, audit and inbox', () => {
  beforeAll(async () => {
    db = getDb();
    owner = await createOwner();
    const adminRole = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } });
    builtinAdminRoleId = adminRole.id;
  });

  afterAll(async () => {
    await db.admin_audit_logs.deleteMany({ where: { created_at: { gte: testStartedAt } } });

    if (createdRequirementIds.size > 0) {
      await db.messages.deleteMany({
        where: { requirement_id: { in: [...createdRequirementIds] } },
      });
      await db.requirement_teachers.deleteMany({
        where: { requirement_id: { in: [...createdRequirementIds] } },
      });
      await db.requirements.deleteMany({
        where: { id: { in: [...createdRequirementIds] } },
      });
    }

    await db.teacher_agreement_acceptances.deleteMany({
      where: { teacher_id: { in: [...createdTeacherIds] } },
    });
    await db.teachers.deleteMany({ where: { id: { in: [...createdTeacherIds] } } });
    await db.schools.deleteMany({ where: { id: { in: [...createdSchoolIds] } } });
    await db.notification_logs.deleteMany({ where: { user_id: { in: [...createdUserIds] } } });
    await db.otp_logs.deleteMany({ where: { user_id: { in: [...createdUserIds] } } });
    await db.users.deleteMany({ where: { id: { in: [...createdUserIds] } } });
    await db.admin_roles.deleteMany({ where: { id: { in: [...createdRoleIds] } } });
    await closeDb();
  });

  it('supports roles, direct creation, forced password change and strict pending-only scope', async () => {
    const roleName = uniqueName('Pending Reviewer');
    const created = await api()
      .post('/v1/admin/roles')
      .set(bearer(owner.token))
      .send({ name: roleName, description: 'Pending teachers only', permissions: ['teachers_pending'] })
      .expect(201);
    const roleId = created.body.data.id as string;
    createdRoleIds.add(roleId);
    expect(created.body.data).toMatchObject({
      name: roleName,
      builtin_key: null,
      permissions: ['teachers_pending'],
      capabilities: [],
      member_count: 0,
      can_edit: true,
      can_archive: true,
    });

    const rolesList = await api().get('/v1/admin/roles').set(bearer(owner.token)).expect(200);
    expect(rolesList.body.data.permission_catalog.pages).toHaveLength(18);
    expect(
      rolesList.body.data.permission_catalog.fixed_capabilities.map(
        (capability: { key: string }) => capability.key,
      ),
    ).toEqual(['team_access', 'audit_log']);

    const duplicate = await api()
      .post('/v1/admin/roles')
      .set(bearer(owner.token))
      .send({ name: roleName.toUpperCase(), permissions: ['dashboard'] })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ROLE_NAME_EXISTS');

    const pending = await createTeacher('pending');
    const approved = await createTeacher('approved');
    const email = uniqueEmail('pendingadmin');
    const temporaryPassword = 'Temp reviewer passphrase 1!';

    const direct = await api()
      .post('/v1/admin/team/members')
      .set(bearer(owner.token))
      .send({
        mode: 'direct',
        email,
        full_name: 'Pending Reviewer Admin',
        mobile: uniqueMobile(),
        admin_role_id: roleId,
        temporary_password: temporaryPassword,
      })
      .expect(201);
    const userId = direct.body.data.member.user_id as string;
    rememberUser(userId);
    expect(direct.body.data).toMatchObject({
      member: {
        email,
        member_status: 'active',
        must_change_password: true,
        role: { id: roleId, builtin_key: null },
      },
      temporary_password: temporaryPassword,
    });

    const tempToken = await login(email, temporaryPassword);
    const blocked = await api()
      .get('/v1/admin/teachers')
      .set(bearer(tempToken))
      .expect(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const allowedSession = await api()
      .get('/v1/auth/session')
      .set(bearer(tempToken))
      .expect(200);
    expect(allowedSession.body.data.admin).toMatchObject({
      role_id: roleId,
      permissions: ['teachers_pending'],
      capabilities: [],
      must_change_password: true,
    });

    const newPassword = 'Fresh reviewer passphrase 2!';
    await api()
      .post('/v1/auth/change-password')
      .set(bearer(tempToken))
      .send({ current_password: temporaryPassword, new_password: newPassword })
      .expect(200);
    let token = await login(email, newPassword);

    const listed = await api()
      .get('/v1/admin/teachers?limit=100')
      .set(bearer(token))
      .expect(200);
    const listedIds = listed.body.data.items.map((item: { teacher_id: string }) => item.teacher_id);
    expect(listedIds).toContain(pending.id);
    expect(listedIds).not.toContain(approved.id);

    const approvedHidden = await api()
      .get(`/v1/admin/teachers/${approved.id}`)
      .set(bearer(token))
      .expect(404);
    expect(approvedHidden.body.error.code).toBe('NOT_FOUND');

    await api().get(`/v1/admin/teachers/${pending.id}`).set(bearer(token)).expect(200);
    await api()
      .post(`/v1/admin/teachers/${pending.id}/approve`)
      .set(bearer(token))
      .send({})
      .expect(200);
    await api()
      .post(`/v1/admin/teachers/${approved.id}/approve`)
      .set(bearer(token))
      .send({})
      .expect(404);

    for (const url of [
      '/v1/admin/schools',
      '/v1/admin/roles',
      '/v1/admin/team/members',
      '/v1/admin/audit-logs',
      '/v1/admin/messages/threads',
      '/v1/notifications',
      '/v1/admin/notifications',
      '/v1/admin/whatsapp/accounts',
      '/v1/admin/whatsapp/summary',
    ]) {
      const response = await api().get(url).set(bearer(token));
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }

    const roleInUse = await api()
      .post(`/v1/admin/roles/${roleId}/archive`)
      .set(bearer(owner.token))
      .expect(409);
    expect(roleInUse.body.error.code).toBe('ROLE_IN_USE');

    const updatedRole = await api()
      .patch(`/v1/admin/roles/${roleId}`)
      .set(bearer(owner.token))
      .send({ permissions: ['teachers', 'admin_messages'] })
      .expect(200);
    expect(updatedRole.body.data.permissions).toEqual(['teachers', 'admin_messages']);

    const stale = await api().get('/v1/auth/session').set(bearer(token)).expect(401);
    expect(stale.body.error.code).toBe('AUTH_INVALID');

    token = await login(email, newPassword);
    const allTeachers = await api()
      .get('/v1/admin/teachers?limit=100')
      .set(bearer(token))
      .expect(200);
    const allIds = allTeachers.body.data.items.map(
      (item: { teacher_id: string }) => item.teacher_id,
    );
    expect(allIds).toContain(pending.id);
    expect(allIds).toContain(approved.id);

    const inbox = await api()
      .get('/v1/admin/messages/threads')
      .set(bearer(token))
      .expect(200);
    expect(inbox.body.data.items).toEqual([]);

    const reassigned = await api()
      .patch(`/v1/admin/team/members/${userId}`)
      .set(bearer(owner.token))
      .send({ admin_role_id: builtinAdminRoleId })
      .expect(200);
    expect(reassigned.body.data.role.id).toBe(builtinAdminRoleId);

    const archived = await api()
      .post(`/v1/admin/roles/${roleId}/archive`)
      .set(bearer(owner.token))
      .expect(200);
    expect(archived.body.data.is_archived).toBe(true);
    expect(archived.body.data.can_archive).toBe(false);

    const restored = await api()
      .post(`/v1/admin/roles/${roleId}/restore`)
      .set(bearer(owner.token))
      .expect(200);
    expect(restored.body.data.is_archived).toBe(false);
  });

  it('enforces Owner/Admin boundaries and invite, suspend, revoke and reactivate flows', async () => {
    const adminEmail = uniqueEmail('builtinadmin');
    const adminTemp = 'Temp builtin admin passphrase 1!';
    const adminNew = 'New builtin admin passphrase 2!';
    const direct = await api()
      .post('/v1/admin/team/members')
      .set(bearer(owner.token))
      .send({
        mode: 'direct',
        email: adminEmail,
        full_name: 'Builtin Admin',
        mobile: uniqueMobile(),
        admin_role_id: builtinAdminRoleId,
        temporary_password: adminTemp,
      })
      .expect(201);
    const adminUserId = direct.body.data.member.user_id as string;
    rememberUser(adminUserId);

    const tempToken = await login(adminEmail, adminTemp);
    await api()
      .post('/v1/auth/change-password')
      .set(bearer(tempToken))
      .send({ current_password: adminTemp, new_password: adminNew })
      .expect(200);
    let adminToken = await login(adminEmail, adminNew);

    const adminSession = await api()
      .get('/v1/auth/session')
      .set(bearer(adminToken))
      .expect(200);
    expect(adminSession.body.data.admin).toMatchObject({
      role_key: 'admin',
      is_owner: false,
      capabilities: ['team_access', 'audit_log'],
    });
    expect(adminSession.body.data.admin.permissions).toHaveLength(18);

    const ownerRole = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'owner' } });
    const adminEditBuiltin = await api()
      .patch(`/v1/admin/roles/${builtinAdminRoleId}`)
      .set(bearer(adminToken))
      .send({ permissions: ['dashboard'] })
      .expect(403);
    expect(adminEditBuiltin.body.error.code).toBe('FORBIDDEN');

    const adminAssignOwner = await api()
      .post('/v1/admin/team/members')
      .set(bearer(adminToken))
      .send({
        mode: 'invite',
        email: uniqueEmail('notowner'),
        full_name: 'Not Owner',
        mobile: uniqueMobile(),
        admin_role_id: ownerRole.id,
      })
      .expect(403);
    expect(adminAssignOwner.body.error.code).toBe('FORBIDDEN');

    const adminManageOwner = await api()
      .post(`/v1/admin/team/members/${owner.userId}/suspend`)
      .set(bearer(adminToken))
      .expect(403);
    expect(adminManageOwner.body.error.code).toBe('FORBIDDEN');

    const ownerRenameBuiltin = await api()
      .patch(`/v1/admin/roles/${builtinAdminRoleId}`)
      .set(bearer(owner.token))
      .send({ name: 'Renamed Admin' })
      .expect(403);
    expect(ownerRenameBuiltin.body.error.code).toBe('FORBIDDEN');

    const selfSuspend = await api()
      .post(`/v1/admin/team/members/${owner.userId}/suspend`)
      .set(bearer(owner.token))
      .expect(409);
    expect(selfSuspend.body.error.code).toBe('SELF_ACTION_NOT_ALLOWED');

    const adminCreatedRole = await api()
      .post('/v1/admin/roles')
      .set(bearer(adminToken))
      .send({ name: uniqueName('Admin Managed'), permissions: ['dashboard'] })
      .expect(201);
    createdRoleIds.add(adminCreatedRole.body.data.id as string);

    let adminSuspended = await api()
      .post(`/v1/admin/team/members/${adminUserId}/suspend`)
      .set(bearer(owner.token))
      .expect(200);
    expect(adminSuspended.body.data.member_status).toBe('suspended');

    const suspendedSession = await api()
      .get('/v1/auth/session')
      .set(bearer(adminToken))
      .expect(403);
    expect(suspendedSession.body.error.code).toBe('ACCOUNT_SUSPENDED');
    const suspendedLogin = await api()
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: adminEmail, password: adminNew })
      .expect(403);
    expect(suspendedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');

    adminSuspended = await api()
      .post(`/v1/admin/team/members/${adminUserId}/reactivate`)
      .set(bearer(owner.token))
      .expect(200);
    expect(adminSuspended.body.data.member_status).toBe('active');
    const staleAfterReactivate = await api()
      .get('/v1/auth/session')
      .set(bearer(adminToken))
      .expect(401);
    expect(staleAfterReactivate.body.error.code).toBe('AUTH_INVALID');
    adminToken = await login(adminEmail, adminNew);

    const inviteEmail = uniqueEmail('invitee');
    const inviteResponse = await api()
      .post('/v1/admin/team/members')
      .set(bearer(adminToken))
      .send({
        mode: 'invite',
        email: inviteEmail,
        full_name: 'Invited Team Member',
        mobile: uniqueMobile(),
        admin_role_id: builtinAdminRoleId,
      })
      .expect(201);
    const inviteUserId = inviteResponse.body.data.member.user_id as string;
    rememberUser(inviteUserId);
    expect(inviteResponse.body.data.member).toMatchObject({
      member_status: 'invited',
      profile_complete: true,
      role: { id: builtinAdminRoleId, builtin_key: 'admin' },
    });
    const firstInviteToken = await inviteTokenFor(inviteUserId);
    const resent = await api()
      .post(`/v1/admin/team/members/${inviteUserId}/resend-invite`)
      .set(bearer(adminToken))
      .expect(200);
    expect(resent.body.data.invite_sent).toBe(true);
    const secondInviteToken = await inviteTokenFor(inviteUserId);
    expect(secondInviteToken).not.toBe(firstInviteToken);

    const staleInvite = await api()
      .post('/v1/auth/invite/accept')
      .send({ token: firstInviteToken, password: 'Invited admin passphrase 1!' })
      .expect(400);
    expect(staleInvite.body.error.code).toBe('AUTH_TOKEN_INVALID');
    await api()
      .post('/v1/auth/invite/accept')
      .send({ token: secondInviteToken, password: 'Invited admin passphrase 1!' })
      .expect(200);
    const acceptedLogin = await api()
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: inviteEmail, password: 'Invited admin passphrase 1!' })
      .expect(200);
    expect(acceptedLogin.body.data.user.role).toBe('admin');

    const cancelledEmail = uniqueEmail('cancelled');
    const cancelled = await api()
      .post('/v1/admin/team/members')
      .set(bearer(adminToken))
      .send({
        mode: 'invite',
        email: cancelledEmail,
        full_name: 'Cancelled Invite',
        mobile: uniqueMobile(),
        admin_role_id: builtinAdminRoleId,
      })
      .expect(201);
    const cancelledUserId = cancelled.body.data.member.user_id as string;
    const cancelledToken = await inviteTokenFor(cancelledUserId);
    await api()
      .delete(`/v1/admin/team/members/${cancelledUserId}/invite`)
      .set(bearer(adminToken))
      .expect(204);
    expect(await db.users.findUnique({ where: { id: cancelledUserId } })).toBeNull();
    const cancelledAccept = await api()
      .post('/v1/auth/invite/accept')
      .send({ token: cancelledToken, password: 'Cancelled invite passphrase 1!' })
      .expect(400);
    expect(cancelledAccept.body.error.code).toBe('AUTH_TOKEN_INVALID');

    const revokedPassword = 'Revoked temp passphrase 1!';
    const revoked = await api()
      .post(`/v1/admin/team/members/${adminUserId}/revoke`)
      .set(bearer(owner.token))
      .send({
        admin_role_id: builtinAdminRoleId,
        temporary_password: revokedPassword,
      })
      .expect(200);
    expect(revoked.body.data).toMatchObject({
      member_status: 'revoked',
      must_change_password: true,
    });
    const revokedSession = await api()
      .get('/v1/auth/session')
      .set(bearer(adminToken))
      .expect(401);
    expect(revokedSession.body.error.code).toBe('AUTH_INVALID');
    const revokedLogin = await api()
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: adminEmail, password: revokedPassword })
      .expect(403);
    expect(revokedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const reactivated = await api()
      .post(`/v1/admin/team/members/${adminUserId}/reactivate`)
      .set(bearer(owner.token))
      .expect(200);
    expect(reactivated.body.data).toMatchObject({
      member_status: 'active',
      must_change_password: true,
    });
    const reactivatedToken = await login(adminEmail, revokedPassword);
    const forcedChange = await api()
      .get('/v1/admin/roles')
      .set(bearer(reactivatedToken))
      .expect(403);
    expect(forcedChange.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('records redacted audit logs, filters and generic admin write fallbacks', async () => {
    expect(
      redactAuditData({
        email: 'person@example.com',
        password: 'plain',
        nested: { access_token: 'secret', keep: true },
        list: [{ authorization: 'bearer', value: 1 }],
      }),
    ).toEqual({
      email: 'person@example.com',
      password: '[redacted]',
      nested: { access_token: '[redacted]', keep: true },
      list: [{ authorization: '[redacted]', value: 1 }],
    });

    const role = await createRole(uniqueName('Audited Role'), ['dashboard']);
    const created = await api()
      .post('/v1/admin/team/members')
      .set(bearer(owner.token))
      .send({
        mode: 'direct',
        email: uniqueEmail('audited'),
        full_name: 'Audited Admin',
        mobile: uniqueMobile(),
        admin_role_id: role.id,
        temporary_password: 'Audited temporary passphrase 1!',
      })
      .expect(201);
    const memberUserId = created.body.data.member.user_id as string;
    rememberUser(memberUserId);

    const auditRow = await waitForAudit(
      'team.member_created_direct',
      (row) => row.entity_id === memberUserId,
    );
    const detail = await api()
      .get(`/v1/admin/audit-logs/${auditRow.id}`)
      .set(bearer(owner.token))
      .expect(200);
    expect(detail.body.data).toMatchObject({
      action: 'team.member_created_direct',
      category: 'team',
      actor: {
        user_id: owner.userId,
        email: owner.email,
        full_name: 'Bootstrap Owner',
      },
      entity_type: 'admin_user',
      entity_id: memberUserId,
      before_data: null,
      after_data: {
        email: created.body.data.member.email,
        full_name: 'Audited Admin',
        password_change_required: true,
        role: detail.body.data.after_data.role,
      },
      ip_address: expect.any(String),
    });
    expect(JSON.stringify(detail.body.data)).not.toContain('Audited temporary passphrase');
    expect(JSON.stringify(detail.body.data)).not.toContain('temporary_password');

    const filtered = await api()
      .get('/v1/admin/audit-logs?category=team&action=team.member_created_direct&limit=1')
      .set(bearer(owner.token))
      .expect(200);
    expect(filtered.body.data.items.length).toBeLessThanOrEqual(1);
    expect(filtered.body.data.pagination.limit).toBe(1);
    expect(filtered.body.data.items[0]).toMatchObject({
      action: 'team.member_created_direct',
      category: 'team',
      entity_id: memberUserId,
    });

    const failedLogin = await api()
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: owner.email, password: 'definitely wrong password' })
      .expect(401);
    expect(failedLogin.body.error.code).toBe('INVALID_CREDENTIALS');
    const failedAudit = await waitForAudit(
      'auth.login_failed',
      (row) => row.entity_id === owner.userId,
    );
    const failedDetail = await api()
      .get(`/v1/admin/audit-logs/${failedAudit.id}`)
      .set(bearer(owner.token))
      .expect(200);
    expect(failedDetail.body.data).toMatchObject({
      actor: { user_id: null, email: owner.email, full_name: 'Bootstrap Owner' },
      summary: 'Failed admin sign-in attempt',
    });
    expect(JSON.stringify(failedDetail.body.data)).not.toContain('definitely wrong password');

    const teacher = await createTeacher('approved');
    await api()
      .post(`/v1/admin/users/${teacher.userId}/ban`)
      .set(bearer(owner.token))
      .send({ ban: true, reason: 'Audit fallback test' })
      .expect(200);
    const fallback = await waitForAudit(
      'http.post',
      (row) => row.entity_id === teacher.userId,
    );
    const fallbackDetail = await api()
      .get(`/v1/admin/audit-logs/${fallback.id}`)
      .set(bearer(owner.token))
      .expect(200);
    expect(fallbackDetail.body.data.category).toBe('teachers');

    const adminEmail = uniqueEmail('auditor');
    const adminTemp = 'Auditor temporary passphrase 1!';
    const adminCreated = await api()
      .post('/v1/admin/team/members')
      .set(bearer(owner.token))
      .send({
        mode: 'direct',
        email: adminEmail,
        full_name: 'Auditor Admin',
        mobile: uniqueMobile(),
        admin_role_id: builtinAdminRoleId,
        temporary_password: adminTemp,
      })
      .expect(201);
    rememberUser(adminCreated.body.data.member.user_id as string);
    const adminFirst = await login(adminEmail, adminTemp);
    await api()
      .post('/v1/auth/change-password')
      .set(bearer(adminFirst))
      .send({ current_password: adminTemp, new_password: 'Auditor new passphrase 2!' })
      .expect(200);
    const adminToken = await login(adminEmail, 'Auditor new passphrase 2!');
    await api().get('/v1/admin/audit-logs').set(bearer(adminToken)).expect(200);

    const noAuditRole = await createRole(uniqueName('No Audit Capability'), ['dashboard']);
    const noAudit = await createDirectAdmin(noAuditRole.id, 'NoAudit');
    const denied = await api()
      .get('/v1/admin/audit-logs')
      .set(bearer(noAudit.token))
      .expect(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');
  });

  it('gates WhatsApp module routes on whatsapp_marketing', async () => {
    const noAccessRole = await createRole(uniqueName('No WhatsApp Access'), ['dashboard']);
    const noAccess = await createDirectAdmin(noAccessRole.id, 'NoWhatsApp');

    for (const url of ['/v1/admin/whatsapp/accounts', '/v1/admin/whatsapp/summary']) {
      const denied = await api().get(url).set(bearer(noAccess.token)).expect(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');
    }

    const whatsappRole = await createRole(uniqueName('WhatsApp Manager'), ['whatsapp_marketing']);
    const allowed = await createDirectAdmin(whatsappRole.id, 'WhatsApp');

    const accounts = await api()
      .get('/v1/admin/whatsapp/accounts')
      .set(bearer(allowed.token))
      .expect(200);
    expect(Array.isArray(accounts.body.data.accounts)).toBe(true);
    await api().get('/v1/admin/whatsapp/summary').set(bearer(allowed.token)).expect(200);
  });

  it('lists only existing admin message threads, shares unread state and audits views', async () => {
    const role = await createRole(uniqueName('Message Reviewer'), ['admin_messages']);
    const adminA = await createDirectAdmin(role.id, 'MessageA');
    const adminB = await createDirectAdmin(role.id, 'MessageB');
    const school = await createSchool();
    const teacher = await createTeacher('approved');
    const requirementTitle = uniqueName('RBAC Inbox Requirement');
    const requirement = await createRequirement(school.id, requirementTitle);
    const candidate = await createCandidate(requirement.id, teacher.id);
    const baseTime = Date.now() - 60_000;

    const requirementMessage = await db.messages.create({
      data: {
        requirement_id: requirement.id,
        requirement_teacher_id: null,
        teacher_id: null,
        to_role: 'admin',
        sent_by: school.userId,
        message_body: 'Requirement level question for admin',
        sent_at: new Date(baseTime),
        seen_at: null,
      },
    });
    await db.messages.create({
      data: {
        requirement_id: requirement.id,
        requirement_teacher_id: candidate.id,
        teacher_id: teacher.id,
        to_role: 'admin',
        sent_by: school.userId,
        message_body: 'Candidate note for admin',
        sent_at: new Date(baseTime + 1000),
        seen_at: null,
      },
    });
    await db.messages.create({
      data: {
        requirement_id: requirement.id,
        requirement_teacher_id: candidate.id,
        teacher_id: teacher.id,
        to_role: 'admin',
        sent_by: school.userId,
        message_body: 'Follow up for admin',
        sent_at: new Date(baseTime + 2000),
        seen_at: null,
      },
    });
    await db.messages.create({
      data: {
        requirement_id: requirement.id,
        requirement_teacher_id: candidate.id,
        teacher_id: teacher.id,
        to_role: 'school',
        sent_by: adminA.userId,
        message_body: 'We are looking into this',
        sent_at: new Date(baseTime + 3000),
        seen_at: null,
      },
    });

    const inboxA = await api()
      .get('/v1/admin/messages/threads')
      .set(bearer(adminA.token))
      .expect(200);
    expect(inboxA.body.data.pagination).toEqual({
      page: 1,
      limit: 50,
      total: 2,
      total_pages: 1,
    });
    expect(inboxA.body.data.items).toHaveLength(2);

    const [candidateThread, requirementThread] = inboxA.body.data.items as Array<{
      requirement_teacher_id: string | null;
      thread_kind: string;
      requirement: { id: string; title: string; status: string };
      school: { id: string; name: string };
      teacher: { id: string; teacher_code: string; full_name: string } | null;
      last_message_preview: string;
      last_message_at: string;
      last_message_to_role: string;
      unread_count: number;
    }>;
    expect(candidateThread).toMatchObject({
      requirement_teacher_id: candidate.id,
      thread_kind: 'candidate',
      requirement: { id: requirement.id, title: requirementTitle },
      school: { id: school.id, name: school.name },
      teacher: { id: teacher.id, full_name: teacher.fullName },
      last_message_preview: 'We are looking into this',
      last_message_to_role: 'school',
      unread_count: 2,
    });
    expect(candidateThread.teacher?.teacher_code).toMatch(/^RBT/);
    expect(requirementThread).toMatchObject({
      requirement_teacher_id: null,
      thread_kind: 'requirement',
      requirement: { id: requirement.id, title: requirementTitle },
      school: { id: school.id, name: school.name },
      teacher: null,
      last_message_preview: 'Requirement level question for admin',
      last_message_to_role: 'admin',
      unread_count: 1,
    });

    const byKind = await api()
      .get('/v1/admin/messages/threads?kind=requirement')
      .set(bearer(adminA.token))
      .expect(200);
    expect(byKind.body.data.items).toHaveLength(1);
    expect(byKind.body.data.items[0].thread_kind).toBe('requirement');

    const byTeacher = await api()
      .get(`/v1/admin/messages/threads?teacher_id=${teacher.id}`)
      .set(bearer(adminA.token))
      .expect(200);
    expect(byTeacher.body.data.items).toHaveLength(1);
    expect(byTeacher.body.data.items[0].thread_kind).toBe('candidate');

    const bySearch = await api()
      .get(`/v1/admin/messages/threads?q=${encodeURIComponent(requirementTitle)}&limit=1&page=2`)
      .set(bearer(adminA.token))
      .expect(200);
    expect(bySearch.body.data.items).toHaveLength(1);
    expect(bySearch.body.data.pagination).toEqual({
      page: 2,
      limit: 1,
      total: 2,
      total_pages: 2,
    });

    const marked = await api()
      .post('/v1/admin/messages/threads/seen')
      .set(bearer(adminA.token))
      .send({ requirement_id: requirement.id, requirement_teacher_id: candidate.id })
      .expect(200);
    expect(marked.body.data).toMatchObject({
      requirement_id: requirement.id,
      requirement_teacher_id: candidate.id,
      marked_count: 2,
    });
    expect(typeof marked.body.data.seen_at).toBe('string');

    const markedAgain = await api()
      .post('/v1/admin/messages/threads/seen')
      .set(bearer(adminB.token))
      .send({ requirement_id: requirement.id, requirement_teacher_id: candidate.id })
      .expect(200);
    expect(markedAgain.body.data).toMatchObject({ marked_count: 0, seen_at: null });

    const inboxB = await api()
      .get('/v1/admin/messages/threads?unread=true')
      .set(bearer(adminA.token))
      .expect(200);
    expect(inboxB.body.data.items).toHaveLength(1);
    expect(inboxB.body.data.items[0].thread_kind).toBe('requirement');
    expect(inboxB.body.data.items[0].unread_count).toBe(1);

    const thread = await api()
      .get('/v1/admin/messages')
      .query({ requirement_id: requirement.id, requirement_teacher_id: candidate.id })
      .set(bearer(adminA.token))
      .expect(200);
    expect(thread.body.data.items).toHaveLength(3);
    expect(thread.body.data.items[2].message_body).toBe('We are looking into this');

    const viewedAudit = await waitForAudit(
      'messages.thread_viewed',
      (row) => row.entity_id === `${requirement.id}:${candidate.id}`,
    );
    const markedAudit = await waitForAudit(
      'messages.thread_marked_seen',
      (row) => row.entity_id === `${requirement.id}:${candidate.id}`,
    );
    for (const auditId of [viewedAudit.id, markedAudit.id]) {
      const detail = await api()
        .get(`/v1/admin/audit-logs/${auditId}`)
        .set(bearer(owner.token))
        .expect(200);
      expect(detail.body.data.category).toBe('messages');
    }

    await api()
      .patch(`/v1/messages/${requirementMessage.id}/seen`)
      .set(bearer(adminB.token))
      .expect(200);
    const singleSeenAudit = await waitForAudit(
      'messages.marked_seen',
      (row) => row.entity_id === requirementMessage.id,
    );
    expect(singleSeenAudit.entity_id).toBe(requirementMessage.id);

    const allRead = await api()
      .get('/v1/admin/messages/threads?unread=false')
      .set(bearer(adminA.token))
      .expect(200);
    expect(allRead.body.data.items).toHaveLength(2);
    expect(allRead.body.data.items.every((item: { unread_count: number }) => item.unread_count === 0)).toBe(true);
  });

  it('promotes an existing admin to Owner by email and invalidates old sessions', async () => {
    const email = uniqueEmail('promoted');
    const temporaryPassword = 'Promoted temp passphrase 1!';
    const created = await api()
      .post('/v1/admin/team/members')
      .set(bearer(owner.token))
      .send({
        mode: 'direct',
        email,
        full_name: 'Promoted Owner',
        mobile: uniqueMobile(),
        admin_role_id: builtinAdminRoleId,
        temporary_password: temporaryPassword,
      })
      .expect(201);
    const userId = created.body.data.member.user_id as string;
    rememberUser(userId);
    const firstToken = await login(email, temporaryPassword);
    await api()
      .post('/v1/auth/change-password')
      .set(bearer(firstToken))
      .send({ current_password: temporaryPassword, new_password: 'Promoted new passphrase 2!' })
      .expect(200);
    const token = await login(email, 'Promoted new passphrase 2!');
    const before = await db.users.findUniqueOrThrow({ where: { id: userId } });

    const result = await assignAdminOwnerByEmail(email);
    expect(result).toEqual({
      role: 'assigned',
      user_id: userId,
      email,
      full_name: 'Promoted Owner',
    });
    const after = await db.users.findUniqueOrThrow({ where: { id: userId } });
    const ownerRole = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'owner' } });
    expect(after.admin_role_id).toBe(ownerRole.id);
    expect(after.access_version).toBe(before.access_version + 1);

    const stale = await api().get('/v1/auth/session').set(bearer(token)).expect(401);
    expect(stale.body.error.code).toBe('AUTH_INVALID');

    const freshToken = await login(email, 'Promoted new passphrase 2!');
    const session = await api()
      .get('/v1/auth/session')
      .set(bearer(freshToken))
      .expect(200);
    expect(session.body.data.admin).toMatchObject({
      role_key: 'owner',
      is_owner: true,
      capabilities: ['team_access', 'audit_log'],
    });
    expect(await assignAdminOwnerByEmail(email)).toEqual({ role: 'already_active' });
    expect(await ensureAdminOwner(undefined)).toEqual({ role: 'already_active' });

    const ownerSession = await api()
      .get('/v1/auth/session')
      .set(bearer(owner.token))
      .expect(200);
    expect(ownerSession.body.data.admin.is_owner).toBe(true);
  });
});
