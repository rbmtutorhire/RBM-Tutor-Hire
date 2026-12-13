'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { api } from '@/lib/api-client';
import { roleHome, roleLabel } from '@/lib/routes';

const teacherLinks = [
  { href: '/teacher', label: 'Dashboard' },
  { href: '/onboarding/teacher', label: 'Onboarding' },
] as const;

const adminLinks = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/teachers', label: 'Teachers' },
  { href: '/admin/schools', label: 'Schools' },
  { href: '/admin/requirements', label: 'Requirements' },
  { href: '/admin/masters', label: 'Masters' },
  { href: '/admin/onboarding/funnel', label: 'Funnel' },
] as const;

const whatsappMarketingLinks = [
  { href: '/admin/whatsapp', label: 'Overview', exact: true },
  { href: '/admin/whatsapp/contacts', label: 'Contacts' },
  { href: '/admin/whatsapp/templates', label: 'Templates' },
  { href: '/admin/whatsapp/campaigns', label: 'Campaigns' },
  { href: '/admin/whatsapp/inbox', label: 'Inbox' },
  { href: '/admin/whatsapp/settings', label: 'Settings' },
] as const;

const marketingRoot = '/admin/whatsapp';

const schoolLinks = [
  { href: '/school', label: 'Dashboard' },
  { href: '/school/requirements', label: 'Requirements' },
  { href: '/school/profile', label: 'Profile' },
] as const;

const schoolOnboardingLinks = [
  { href: '/onboarding/school', label: 'Onboarding' },
  { href: '/school/profile', label: 'Profile' },
] as const;

const schoolLegacyOnboardingLinks = [{ href: '/school/profile', label: 'Profile' }] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const inMarketing = pathname.startsWith(marketingRoot);
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.me.get,
    enabled: user?.role === 'school',
  });
  const marketingSummaryQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'summary'],
    queryFn: api.admin.whatsapp.summary,
    enabled: user?.role === 'admin' && inMarketing,
    refetchInterval: 60_000,
  });
  const schoolNeedsOnboarding =
    user?.role === 'school' &&
    meQuery.data?.school !== undefined &&
    meQuery.data.school.submitted_at === null;

  if (user === null) {
    return null;
  }

  const contentWidth =
    user.role === 'admin'
      ? 'max-w-[1440px]'
      : user.role === 'school'
        ? 'max-w-[1200px]'
        : 'max-w-[720px]';

  async function signOut(): Promise<void> {
    setSigningOut(true);

    try {
      await logout();
      router.replace('/auth/login');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface">
        <div
          className={`mx-auto flex ${contentWidth} flex-wrap items-center justify-between gap-3 px-5 py-4`}
        >
          <div className="flex min-w-0 items-center gap-4">
            <Logo href={roleHome(user.role)} />
            <span className="hidden rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary sm:inline">
              {roleLabel(user.role)}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {user.role === 'admin' ? (
              <Link
                className="inline-flex min-h-11 items-center rounded-full border border-line px-3 text-sm font-semibold text-ink-secondary hover:border-primary hover:text-primary"
                href={inMarketing ? '/admin' : marketingRoot}
              >
                {inMarketing ? 'Back to Marketplace' : 'WhatsApp Marketing'}
              </Link>
            ) : null}
            <span className="hidden text-sm text-ink-secondary md:inline">{user.email}</span>
            <Button variant="outline" size="sm" loading={signingOut} onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
        {(() => {
          const links =
            user.role === 'teacher'
              ? teacherLinks
              : user.role === 'admin'
                ? inMarketing
                  ? whatsappMarketingLinks
                  : adminLinks
                : schoolNeedsOnboarding
                  ? meQuery.data?.school?.onboarding_version === 1
                    ? schoolLegacyOnboardingLinks
                    : schoolOnboardingLinks
                  : schoolLinks;

          return (
            <nav
              aria-label={`${roleLabel(user.role)} navigation`}
              className={`mx-auto flex ${contentWidth} gap-x-5 overflow-x-auto px-5 pb-3 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
            >
              {links.map((link) => {
                const disabled = 'disabled' in link && link.disabled === true;
                const exact = 'exact' in link && link.exact === true;
                const badgeCount =
                  link.href === '/admin/whatsapp/templates'
                    ? (marketingSummaryQuery.data?.templates_pending ?? 0)
                    : link.href === '/admin/whatsapp/inbox'
                      ? (marketingSummaryQuery.data?.unread_total ?? 0)
                      : 0;
                const active = exact
                  ? pathname === link.href
                  : link.href === roleHome(user.role)
                    ? pathname === link.href
                    : pathname.startsWith(link.href);

                if (disabled) {
                  return (
                    <span
                      key={link.href}
                      aria-disabled="true"
                      title={`${link.label} is coming later`}
                      className="inline-flex min-h-11 shrink-0 cursor-not-allowed items-center gap-2 whitespace-nowrap text-ink-muted"
                    >
                      {link.label}
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                        Coming later
                      </span>
                    </span>
                  );
                }

                return (
                  <Link
                    key={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active
                        ? 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap font-semibold text-primary'
                        : 'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-ink-secondary hover:text-primary'
                    }
                    href={link.href}
                  >
                    {link.label}
                    {badgeCount > 0 ? (
                      <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold leading-none text-warning">
                        {badgeCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          );
        })()}
      </header>
      <main className={`mx-auto ${contentWidth} px-5 py-8 sm:py-10`}>{children}</main>
      <footer
        className={`mx-auto flex ${contentWidth} flex-wrap items-center justify-between gap-3 px-5 pb-8 text-xs text-ink-muted`}
      >
        <span>RBMTutorHire</span>
        <nav className="flex items-center gap-4">
          <Link className="underline" href="/auth/change-password">
            Change password
          </Link>
          {user.whatsapp_verified ? null : (
            <Link className="underline" href="/auth/verify-mobile">
              Verify mobile
            </Link>
          )}
        </nav>
      </footer>
    </div>
  );
}
