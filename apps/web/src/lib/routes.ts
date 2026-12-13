import type { SessionUser } from '@rbm/contracts';

export function roleHome(role: SessionUser['role']): string {
  if (role === 'teacher') {
    return '/teacher';
  }

  if (role === 'school') {
    return '/school';
  }

  return '/admin';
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
