const teacherOnboardingPaths = new Set([
  '/teacher/profile',
  '/teacher/documents',
  '/teacher/agreement',
  '/teacher/mobile',
]);

export function isOnboardingExempt(
  role: 'teacher' | 'school' | 'admin',
  pathname: string,
): boolean {
  if (role === 'admin') {
    return true;
  }

  if (pathname === '/onboarding' || pathname.startsWith('/onboarding/')) {
    return true;
  }

  if (pathname.startsWith('/auth/')) {
    return true;
  }

  if (role === 'teacher') {
    return teacherOnboardingPaths.has(pathname);
  }

  return pathname === '/school/profile';
}
