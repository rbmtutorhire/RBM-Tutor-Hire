'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { useAuth } from '@/components/auth-provider';
import { AdminShell } from '@/components/admin/admin-shell';
import { NotificationBellLink } from '@/components/notifications/notification-bell';
import { SchoolShell, type SchoolNavMode } from '@/components/school/school-shell';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/ui/logo';
import { WhatsappAccountMenu } from '@/components/whatsapp/whatsapp-account-menu';
import { WhatsappAccountSwitcher } from '@/components/whatsapp/whatsapp-account-switcher';
import { WhatsappAudienceSwitcher } from '@/components/whatsapp/whatsapp-audience-switcher';
import { WhatsappInboxEventsBridge } from '@/components/whatsapp/whatsapp-inbox-events';
import { WhatsappMobileContext } from '@/components/whatsapp/whatsapp-mobile-context';
import { TeacherMobileNav } from '@/components/teacher/teacher-mobile-nav';
import { adminHasPermission } from '@/lib/admin-permissions';
import { api } from '@/lib/api-client';
import { roleHome, roleLabel } from '@/lib/routes';
import { whatsappAccountQueryKey } from '@/lib/whatsapp-query-keys';

const teacherLinks = [
  { href: '/teacher', label: 'Dashboard' },
  { href: '/teacher/requests', label: 'Requests' },
  { href: '/teacher/responses', label: 'Responses' },
  { href: '/onboarding/teacher', label: 'Onboarding' },
] as const;

const whatsappMarketingLinks = [
  { href: '/admin/whatsapp', label: 'Overview', exact: true },
  { href: '/admin/whatsapp/contacts', label: 'Contacts' },
  { href: '/admin/whatsapp/templates', label: 'Templates' },
  { href: '/admin/whatsapp/campaigns', label: 'Campaigns' },
  { href: '/admin/whatsapp/inbox', label: 'Inbox' },
  { href: '/admin/whatsapp/accounts', label: 'Accounts' },
  { href: '/admin/whatsapp/settings', label: 'Settings' },
] as const;

const marketingRoot = '/admin/whatsapp';

const audienceScopedPrefixes = [
  '/admin/whatsapp/contacts',
  '/admin/whatsapp/templates',
  '/admin/whatsapp/campaigns',
  '/admin/whatsapp/inbox',
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const adminCanUseWhatsApp =
    user?.role === 'admin' && adminHasPermission(user.admin, 'whatsapp_marketing');
  const inMarketing =
    adminCanUseWhatsApp &&
    (pathname === marketingRoot || pathname.startsWith(`${marketingRoot}/`));
  const audienceScoped = audienceScopedPrefixes.some((prefix) => pathname.startsWith(prefix));
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: api.me.get,
    enabled: user?.role === 'school',
  });
  const marketingSummaryQuery = useQuery({
    queryKey: whatsappAccountQueryKey('summary'),
    queryFn: api.admin.whatsapp.summary,
    enabled: user?.role === 'admin' && inMarketing,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible' ? 60_000 : false,
    refetchIntervalInBackground: false,
  });
  const schoolNeedsOnboarding =
    user?.role === 'school' &&
    meQuery.data?.school !== undefined &&
    meQuery.data.school.submitted_at === null;
  const navRef = useRef<HTMLElement>(null);
  const [navOverflow, setNavOverflow] = useState({ left: false, right: false });

  const updateNavOverflow = useCallback(() => {
    const nav = navRef.current;

    if (nav === null) {
      return;
    }

    const left = nav.scrollLeft > 1;
    const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;

    setNavOverflow((current) =>
      current.left === left && current.right === right ? current : { left, right },
    );
  }, []);

  const revealActiveNav = useCallback(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');

    if (nav === null || nav === undefined || active === null || active === undefined) {
      return;
    }

    const navRect = nav.getBoundingClientRect();

    if (navRect.width === 0) {
      return;
    }

    const activeRect = active.getBoundingClientRect();
    const maxScroll = Math.max(0, nav.scrollWidth - nav.clientWidth);
    const target =
      nav.scrollLeft + (activeRect.left - navRect.left) - (navRect.width - activeRect.width) / 2;

    nav.scrollLeft = Math.min(Math.max(0, target), maxScroll);
  }, []);

  useEffect(() => {
    revealActiveNav();
    updateNavOverflow();

    const nav = navRef.current;
    const observer =
      nav !== null && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            revealActiveNav();
            updateNavOverflow();
          })
        : null;

    if (nav !== null) {
      observer?.observe(nav);
    }

    window.addEventListener('resize', updateNavOverflow);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateNavOverflow);
    };
  }, [inMarketing, pathname, revealActiveNav, updateNavOverflow, user?.role, adminCanUseWhatsApp]);

  if (user === null) {
    return null;
  }

  async function signOut(): Promise<void> {
    setSigningOut(true);

    try {
      await logout();
      router.replace('/auth/login');
    } finally {
      setSigningOut(false);
    }
  }

  if (user.role === 'admin' && !inMarketing) {
    return (
      <AdminShell
        pathname={pathname}
        admin={user.admin}
        email={user.email}
        whatsappVerified={user.whatsapp_verified}
        signingOut={signingOut}
        onSignOut={signOut}
      >
        {children}
      </AdminShell>
    );
  }

  if (user.role === 'school') {
    const navMode: SchoolNavMode = schoolNeedsOnboarding
      ? meQuery.data?.school?.onboarding_version === 1
        ? 'legacy-onboarding'
        : 'onboarding'
      : 'default';

    return (
      <SchoolShell
        pathname={pathname}
        email={user.email}
        whatsappVerified={user.whatsapp_verified}
        school={meQuery.data?.school}
        schoolLoading={meQuery.isLoading}
        navMode={navMode}
        signingOut={signingOut}
        onSignOut={signOut}
      >
        {children}
      </SchoolShell>
    );
  }

  const marketingHeader = user.role === 'admin' && inMarketing;
  const isTeacher = user.role === 'teacher';
  const teacherAmbient =
    isTeacher &&
    (pathname === '/teacher' ||
      pathname.startsWith('/teacher/requests') ||
      pathname.startsWith('/teacher/responses'));

  const contentWidth = user.role === 'admin' ? 'max-w-[1440px]' : 'max-w-[720px]';

  const headerClassName = `mx-auto flex ${contentWidth} flex-wrap items-center justify-between gap-3 px-5 py-4`;

  const mainClassName = isTeacher
    ? 'mx-auto max-w-[720px] px-4 pb-28 pt-6 sm:px-6 md:pb-10 md:pt-8 lg:px-8'
    : `mx-auto ${contentWidth} px-5 py-8 sm:py-10`;

  const footerClassName = isTeacher
    ? `mx-auto hidden ${contentWidth} flex-wrap items-center justify-between gap-3 px-4 pb-8 text-xs text-ink-muted sm:px-6 md:flex lg:px-8`
    : `mx-auto flex ${contentWidth} flex-wrap items-center justify-between gap-3 px-5 pb-8 text-xs text-ink-muted`;

  const links = isTeacher ? teacherLinks : whatsappMarketingLinks;

  const navigation = (
    <div
      className={
        isTeacher
          ? 'relative mx-auto hidden w-full max-w-[720px] px-4 pb-2 sm:px-6 md:block lg:px-8'
          : `relative mx-auto ${contentWidth}`
      }
    >
      <div className="relative">
        <nav
          ref={navRef}
          aria-label={`${roleLabel(user.role)} navigation`}
          className={
            isTeacher
              ? 'mx-auto flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/80 bg-surface/75 p-1 text-sm shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_4px_14px_rgb(15_23_42/0.06)] backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
              : 'flex gap-x-5 overflow-x-auto px-5 pb-3 pt-1 text-sm sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          }
          onScroll={updateNavOverflow}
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
              : link.href === roleHome(user.role, user.admin)
                ? pathname === link.href
                : pathname.startsWith(link.href);

            if (disabled) {
              return (
                <span
                  key={link.href}
                  aria-disabled="true"
                  title={`${link.label} is coming later`}
                  className="inline-flex min-h-11 min-w-11 shrink-0 cursor-not-allowed items-center justify-center gap-2 whitespace-nowrap text-ink-muted"
                >
                  {link.label}
                  <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    Coming later
                  </span>
                </span>
              );
            }

            const linkClassName = isTeacher
              ? `relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-ink-inverse shadow-sm'
                    : 'text-ink-secondary hover:bg-primary-soft/70 hover:text-primary'
                }`
              : active
                ? 'relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control px-0.5 font-semibold text-primary'
                : 'relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center whitespace-nowrap rounded-control px-0.5 text-ink-secondary hover:text-primary';

            return (
              <Link
                key={link.href}
                aria-current={active ? 'page' : undefined}
                className={linkClassName}
                href={link.href}
              >
                {link.label}
                {badgeCount > 0 ? (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold leading-none text-warning">
                    {badgeCount}
                  </span>
                ) : null}
                {active ? (
                  isTeacher ? (
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-1 h-0.5 rounded-full bg-accent"
                    />
                  )
                ) : null}
              </Link>
            );
          })}
        </nav>
        {navOverflow.left ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-linear-to-r from-surface via-surface/80 to-transparent ${
              isTeacher ? 'rounded-l-full' : ''
            }`}
          />
        ) : null}
        {navOverflow.right ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-surface via-surface/80 to-transparent ${
              isTeacher ? 'rounded-r-full' : ''
            }`}
          />
        ) : null}
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-dvh bg-canvas${inMarketing ? ' whatsapp-marketing' : ''}${
        isTeacher ? ' teacher-app' : ''
      }${teacherAmbient ? ' teacher-ambient' : ''}`}
    >
      {user.role === 'admin' && inMarketing ? <WhatsappInboxEventsBridge /> : null}
      <header className={isTeacher ? 'teacher-topbar border-b' : 'border-b border-line bg-surface'}>
        {marketingHeader ? (
          <div className={`mx-auto flex ${contentWidth} flex-wrap items-center gap-3 px-5 py-4`}>
            <div className="mr-auto flex min-w-0 items-center gap-4">
              <Logo href={marketingRoot} />
              <span className="hidden rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary sm:inline">
                {roleLabel(user.role)}
              </span>
            </div>
            <div className="order-3 hidden w-full min-w-0 items-center gap-3 sm:flex lg:order-2 lg:w-auto">
              <WhatsappAccountSwitcher />
              {audienceScoped ? <WhatsappAudienceSwitcher /> : null}
            </div>
            <div className="order-2 flex shrink-0 items-center lg:order-3">
              <WhatsappAccountMenu email={user.email} signingOut={signingOut} onSignOut={signOut} />
            </div>
            <div className="order-3 w-full sm:hidden">
              <WhatsappMobileContext audienceScoped={audienceScoped} />
            </div>
          </div>
        ) : isTeacher ? (
          <div className="mx-auto flex max-w-[720px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6 md:flex-nowrap md:py-2.5 lg:px-8">
            <div className="flex shrink-0 items-center gap-2">
              <Logo href={roleHome(user.role, user.admin)} />
              <span className="hidden whitespace-nowrap rounded-full border border-primary/10 bg-primary-soft/80 px-2.5 py-1 text-xs font-semibold text-primary sm:inline">
                {roleLabel(user.role)}
              </span>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <NotificationBellLink role="teacher" href="/teacher/notifications" />
              <span className="hidden text-sm text-ink-secondary lg:inline">{user.email}</span>
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                loading={signingOut}
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          </div>
        ) : (
          <div className={headerClassName}>
            <div className="flex min-w-0 items-center gap-4">
              <Logo href={roleHome(user.role, user.admin)} />
              <span className="hidden rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary sm:inline">
                {roleLabel(user.role)}
              </span>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
              {adminCanUseWhatsApp ? (
                <Link
                  className="inline-flex min-h-11 items-center rounded-full border border-line px-3 text-sm font-semibold text-ink-secondary hover:border-primary hover:text-primary"
                  href={marketingRoot}
                >
                  WhatsApp Marketing
                </Link>
              ) : null}
              <span className="hidden text-sm text-ink-secondary lg:inline">{user.email}</span>
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                loading={signingOut}
                onClick={() => void signOut()}
              >
                Sign out
              </Button>
            </div>
          </div>
        )}
        {navigation}
      </header>
      <main className={mainClassName}>{children}</main>
      {isTeacher ? (
        <TeacherMobileNav
          pathname={pathname}
          email={user.email}
          whatsappVerified={user.whatsapp_verified}
          signingOut={signingOut}
          onSignOut={signOut}
        />
      ) : null}
      <footer className={footerClassName}>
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
