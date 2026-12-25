import type { AdminAccess, SessionUser } from '@rbm/contracts';

import { adminLandingPath } from '@/lib/admin-permissions';

export function roleHome(role: SessionUser['role'], admin?: AdminAccess): string {
  if (role === 'teacher') {
    return '/teacher';
  }

  if (role === 'school') {
    return '/school';
  }

  if (admin?.must_change_password === true) {
    return '/auth/change-password';
  }

  return adminLandingPath(admin) ?? '/admin';
}

export function roleLabel(role: SessionUser['role']): string {
  if (role === 'teacher') {
    return 'Teacher';
  }

  if (role === 'school') {
    return 'School';
  }

  return 'Admin';
}

export function maskMobile(mobile: string | null): string {
  if (mobile === null || mobile.length < 4) {
    return 'your registered mobile';
  }

  return `${'•'.repeat(Math.max(0, mobile.length - 4))}${mobile.slice(-4)}`;
}

export function safeNextPath(value: string | null, fallback: string): string {
  if (
    value === null ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value === '/auth' ||
    value.startsWith('/auth/')
  ) {
    return fallback;
  }

  return value;
}

export function postAuthDestination(
  user: Pick<SessionUser, 'role' | 'admin'>,
  next: string | null,
): string {
  const home = roleHome(user.role, user.admin);

  if (user.role === 'admin' && user.admin?.must_change_password === true) {
    return '/auth/change-password';
  }

  return safeNextPath(next, home);
}
