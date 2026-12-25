import type { NotificationRole } from '@rbm/contracts';

export const NOTIFICATIONS_PAGE_SIZE = 20;

export function notificationsUnreadQueryKey(userId: string | undefined) {
  return ['notifications', 'unread', userId ?? 'anonymous'] as const;
}

export function notificationsHistoryQueryKey(userId: string | undefined, page: number) {
  return ['notifications', 'history', userId ?? 'anonymous', page] as const;
}

export const notificationsUnreadPrefix = ['notifications', 'unread'] as const;
export const notificationsHistoryPrefix = ['notifications', 'history'] as const;

export function formatUnreadBadge(count: number | undefined): string | null {
  if (count === undefined || !Number.isFinite(count) || count <= 0) {
    return null;
  }

  return count > 9 ? '9+' : String(Math.floor(count));
}

const uuidPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const teacherRequestLinkPattern = new RegExp(`^/teacher/requests/${uuidPattern}$`);
const schoolCandidateLinkPattern = new RegExp(
  `^/school/requirements/${uuidPattern}/candidates/${uuidPattern}$`,
);
const adminSchoolLinkPattern = new RegExp(`^/admin/schools/${uuidPattern}$`);

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 0x1f) {
      return true;
    }
  }

  return false;
}

export function safeNotificationDeepLink(
  role: NotificationRole,
  deepLink: string | null,
): string | null {
  if (
    deepLink === null ||
    !deepLink.startsWith('/') ||
    deepLink.startsWith('//') ||
    deepLink.includes('\\') ||
    hasControlCharacter(deepLink)
  ) {
    return null;
  }

  if (role === 'teacher') {
    return deepLink === '/teacher/profile' || teacherRequestLinkPattern.test(deepLink)
      ? deepLink
      : null;
  }

  if (role === 'school') {
    return deepLink === '/school/profile' || schoolCandidateLinkPattern.test(deepLink)
      ? deepLink
      : null;
  }

  if (deepLink === '/admin/requests' || deepLink === '/admin/requirements') {
    return deepLink;
  }

  return adminSchoolLinkPattern.test(deepLink) ? deepLink : null;
}
