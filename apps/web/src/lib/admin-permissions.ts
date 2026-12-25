import type {
  AdminAccess,
  AdminFixedCapability,
  AdminPagePermission,
} from '@rbm/contracts';

export type AdminPermissionKey = AdminPagePermission | AdminFixedCapability;

export interface AdminAccessRequirement {
  anyOf: readonly AdminPermissionKey[];
}

const FIXED_CAPABILITIES: readonly AdminFixedCapability[] = ['team_access', 'audit_log'];

export const ADMIN_LANDING_ROUTES: readonly { path: string; permission: AdminPagePermission }[] = [
  { path: '/admin', permission: 'dashboard' },
  { path: '/admin/teachers?view=pending', permission: 'teachers_pending' },
  { path: '/admin/onboarding/funnel', permission: 'onboarding_funnel' },
  { path: '/admin/teachers?view=all', permission: 'teachers' },
  { path: '/admin/schools', permission: 'schools' },
  { path: '/admin/requirements', permission: 'requirements' },
  { path: '/admin/requests', permission: 'pipeline' },
  { path: '/admin/messages', permission: 'admin_messages' },
  { path: '/admin/templates', permission: 'templates' },
  { path: '/admin/notifications', permission: 'admin_notifications' },
  { path: '/admin/masters', permission: 'master_data' },
  { path: '/admin/notifications/settings', permission: 'channel_settings' },
  { path: '/admin/notifications/email-delivery', permission: 'email_delivery' },
  { path: '/admin/notifications/deliveries', permission: 'delivery_failures' },
  { path: '/admin/whatsapp', permission: 'whatsapp_marketing' },
];

function isFixedCapability(key: AdminPermissionKey): key is AdminFixedCapability {
  return (FIXED_CAPABILITIES as readonly string[]).includes(key);
}

export function normalizeAdminPath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed.length === 0 ? '/' : trimmed;
}

function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function requirementForAdminPath(pathname: string): AdminAccessRequirement | null {
  const normalized = normalizeAdminPath(pathname);

  if (normalized === '/admin') {
    return { anyOf: ['dashboard'] };
  }

  if (matchesPath(normalized, '/admin/approvals')) {
    return { anyOf: ['teachers_pending', 'onboarding_funnel'] };
  }

  if (matchesPath(normalized, '/admin/teachers')) {
    return { anyOf: ['teachers', 'teachers_pending'] };
  }

  if (matchesPath(normalized, '/admin/onboarding/funnel')) {
    return { anyOf: ['onboarding_funnel'] };
  }

  if (matchesPath(normalized, '/admin/schools')) {
    return { anyOf: ['schools'] };
  }

  if (matchesPath(normalized, '/admin/requirements')) {
    return { anyOf: ['requirements'] };
  }

  if (matchesPath(normalized, '/admin/requests')) {
    return { anyOf: ['pipeline', 'requirements'] };
  }

  if (matchesPath(normalized, '/admin/messages')) {
    return { anyOf: ['admin_messages'] };
  }

  if (matchesPath(normalized, '/admin/masters')) {
    return { anyOf: ['master_data'] };
  }

  if (matchesPath(normalized, '/admin/terms')) {
    return { anyOf: ['terms'] };
  }

  if (matchesPath(normalized, '/admin/templates')) {
    return { anyOf: ['templates'] };
  }

  if (matchesPath(normalized, '/admin/notifications/settings')) {
    return { anyOf: ['channel_settings'] };
  }

  if (matchesPath(normalized, '/admin/notifications/email-delivery')) {
    return { anyOf: ['email_delivery'] };
  }

  if (matchesPath(normalized, '/admin/notifications/deliveries')) {
    return { anyOf: ['delivery_failures'] };
  }

  if (matchesPath(normalized, '/admin/notifications')) {
    return { anyOf: ['admin_notifications'] };
  }

  if (matchesPath(normalized, '/admin/team')) {
    return { anyOf: ['team_access'] };
  }

  if (matchesPath(normalized, '/admin/audit-logs')) {
    return { anyOf: ['audit_log'] };
  }

  if (matchesPath(normalized, '/admin/commissions')) {
    return { anyOf: ['commissions'] };
  }

  if (matchesPath(normalized, '/admin/invoices')) {
    return { anyOf: ['invoices'] };
  }

  if (matchesPath(normalized, '/admin/whatsapp')) {
    return { anyOf: ['whatsapp_marketing'] };
  }

  return null;
}

export function adminHasPermission(
  admin: AdminAccess | null | undefined,
  permission: AdminPagePermission,
): boolean {
  return admin?.permissions.includes(permission) === true;
}

export function adminHasCapability(
  admin: AdminAccess | null | undefined,
  capability: AdminFixedCapability,
): boolean {
  return admin?.capabilities.includes(capability) === true;
}

export function adminHasAccessKey(
  admin: AdminAccess | null | undefined,
  key: AdminPermissionKey,
): boolean {
  return isFixedCapability(key) ? adminHasCapability(admin, key) : adminHasPermission(admin, key);
}

export function adminSatisfiesRequirement(
  admin: AdminAccess | null | undefined,
  requirement: AdminAccessRequirement,
): boolean {
  return requirement.anyOf.some((key) => adminHasAccessKey(admin, key));
}

export function canAccessAdminPath(
  admin: AdminAccess | null | undefined,
  pathname: string,
): boolean {
  const requirement = requirementForAdminPath(pathname);
  return requirement !== null && adminSatisfiesRequirement(admin, requirement);
}

export function adminLandingPath(admin: AdminAccess | null | undefined): string | null {
  if (admin === null || admin === undefined) {
    return null;
  }

  if (admin.permissions.includes('dashboard')) {
    return '/admin';
  }

  const permitted = ADMIN_LANDING_ROUTES.find((route) =>
    adminHasPermission(admin, route.permission),
  );

  if (permitted !== undefined) {
    return permitted.path;
  }

  if (adminHasCapability(admin, 'team_access')) {
    return '/admin/team';
  }

  if (adminHasCapability(admin, 'audit_log')) {
    return '/admin/audit-logs';
  }

  return null;
}
