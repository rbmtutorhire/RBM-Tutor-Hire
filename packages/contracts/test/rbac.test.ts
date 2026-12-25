import { describe, expect, it } from 'vitest';

import {
  ADMIN_FIXED_CAPABILITIES,
  ADMIN_PAGE_PERMISSIONS,
  adminAccessSchema,
  adminAuditCategorySchema,
  adminAuditLogListQuerySchema,
  adminMessageInboxQuerySchema,
  adminMessageThreadSeenRequestSchema,
  adminRoleCreateRequestSchema,
  adminRoleUpdateRequestSchema,
  adminTeamMemberCreateRequestSchema,
  adminTeamMemberUpdateRequestSchema,
  adminTeamRevokeRequestSchema,
} from '../src/index.js';

describe('admin RBAC, audit and inbox contracts', () => {
  it('defines the 18 selectable page permissions and two fixed capabilities', () => {
    expect(ADMIN_PAGE_PERMISSIONS).toHaveLength(18);
    expect(new Set(ADMIN_PAGE_PERMISSIONS.map((permission) => permission.key)).size).toBe(18);
    expect(ADMIN_FIXED_CAPABILITIES.map((capability) => capability.key)).toEqual([
      'team_access',
      'audit_log',
    ]);
  });

  it('validates admin role create and update payloads', () => {
    expect(
      adminRoleCreateRequestSchema.safeParse({
        name: 'Teacher reviewer',
        permissions: ['teachers_pending'],
      }).success,
    ).toBe(true);
    expect(
      adminRoleCreateRequestSchema.safeParse({
        name: 'No access',
        permissions: [],
      }).success,
    ).toBe(false);
    expect(
      adminRoleCreateRequestSchema.safeParse({
        name: 'Duplicate access',
        permissions: ['teachers', 'teachers'],
      }).success,
    ).toBe(false);
    expect(adminRoleUpdateRequestSchema.safeParse({}).success).toBe(false);
    expect(adminRoleUpdateRequestSchema.safeParse({ description: null }).success).toBe(true);
  });

  it('validates team member create, update and revoke payloads', () => {
    const base = {
      mode: 'invite',
      email: 'Admin@Example.com',
      full_name: 'Asha Rao',
      mobile: '9876543210',
      admin_role_id: '00000000-0000-4000-8000-000000000002',
    };

    expect(adminTeamMemberCreateRequestSchema.parse(base)).toMatchObject({
      email: 'admin@example.com',
      mode: 'invite',
    });
    expect(
      adminTeamMemberCreateRequestSchema.safeParse({ ...base, full_name: '   ' }).success,
    ).toBe(false);
    expect(
      adminTeamMemberCreateRequestSchema.safeParse({ ...base, mobile: '12345' }).success,
    ).toBe(false);
    expect(adminTeamMemberUpdateRequestSchema.safeParse({}).success).toBe(false);
    expect(adminTeamMemberUpdateRequestSchema.safeParse({ full_name: 'New Name' }).success).toBe(
      true,
    );
    expect(adminTeamRevokeRequestSchema.safeParse({ admin_role_id: base.admin_role_id }).success).toBe(
      false,
    );
    expect(
      adminTeamRevokeRequestSchema.safeParse({
        admin_role_id: base.admin_role_id,
        temporary_password: 'new member passphrase',
      }).success,
    ).toBe(true);
  });

  it('validates admin access, audit and inbox query shapes', () => {
    expect(
      adminAccessSchema.parse({
        role_id: '00000000-0000-4000-8000-000000000002',
        role_name: 'Owner',
        role_key: 'owner',
        is_owner: true,
        permissions: ADMIN_PAGE_PERMISSIONS.map((permission) => permission.key),
        capabilities: ['team_access', 'audit_log'],
        must_change_password: false,
      }),
    ).toMatchObject({ is_owner: true });
    expect(adminAuditCategorySchema.safeParse('team').success).toBe(true);
    expect(adminAuditLogListQuerySchema.parse({})).toMatchObject({ page: 1, limit: 50 });
    expect(adminAuditLogListQuerySchema.safeParse({ category: 'unknown' }).success).toBe(false);
    expect(adminMessageInboxQuerySchema.parse({})).toMatchObject({ page: 1, limit: 50 });
    expect(adminMessageInboxQuerySchema.safeParse({ unread: 'yes' }).success).toBe(false);
    expect(
      adminMessageThreadSeenRequestSchema.safeParse({
        requirement_id: '00000000-0000-4000-8000-000000000003',
      }).success,
    ).toBe(true);
  });
});
