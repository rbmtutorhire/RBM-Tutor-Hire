'use client';

import type { SchoolSummary } from '@rbm/contracts';
import {
  Bell,
  Building2,
  ClipboardList,
  House,
  KeyRound,
  ListChecks,
  LogOut,
  Menu,
  Smartphone,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { NotificationBellLink } from '@/components/notifications/notification-bell';
import { SchoolAccountMenu } from '@/components/school/school-account-menu';
import { SchoolStatusBadge } from '@/components/school/school-status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Logo } from '@/components/ui/logo';
import { cn } from '@/lib/utils';

export type SchoolNavMode = 'default' | 'onboarding' | 'legacy-onboarding';

interface SchoolNavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  active: (pathname: string) => boolean;
}

const dashboardItem: SchoolNavItem = {
  href: '/school',
  label: 'Dashboard',
  description: 'Overview and next steps',
  icon: House,
  active: (pathname) => pathname === '/school',
};

const requirementsItem: SchoolNavItem = {
  href: '/school/requirements',
  label: 'Requirements',
  description: 'Draft, publish and manage roles',
  icon: ClipboardList,
  active: (pathname) => pathname.startsWith('/school/requirements'),
};

const profileItem: SchoolNavItem = {
  href: '/school/profile',
  label: 'Profile',
  description: 'Identity, contacts and documents',
  icon: Building2,
  active: (pathname) => pathname.startsWith('/school/profile'),
};

const onboardingItem: SchoolNavItem = {
  href: '/onboarding/school',
  label: 'Onboarding',
  description: 'Complete school verification',
  icon: ListChecks,
  active: (pathname) => pathname.startsWith('/onboarding/school'),
};

const notificationsItem: SchoolNavItem = {
  href: '/school/notifications',
  label: 'Notifications',
  description: 'Updates, alerts and read status',
  icon: Bell,
  active: (pathname) => pathname.startsWith('/school/notifications'),
};

function navItemsFor(mode: SchoolNavMode): SchoolNavItem[] {
  if (mode === 'legacy-onboarding') {
    return [profileItem, notificationsItem];
  }

  if (mode === 'onboarding') {
    return [onboardingItem, profileItem, notificationsItem];
  }

  return [dashboardItem, requirementsItem, profileItem, notificationsItem];
}

function SchoolIdentity({
  school,
  loading,
  compact = false,
}: {
  school: SchoolSummary | undefined;
  loading: boolean;
  compact?: boolean;
}) {
  const initial = school?.name.trim().charAt(0).toUpperCase() || 'S';

  return (
    <div className={cn('flex min-w-0 items-center gap-3', compact && 'gap-2.5')}>
      <span
        aria-hidden="true"
        className={cn(
          'flex shrink-0 items-center justify-center rounded-control bg-primary-soft font-serif font-semibold text-primary shadow-[inset_0_0_0_1px_rgb(18_59_102/0.08)]',
          compact ? 'size-9 text-base' : 'size-10 text-lg',
        )}
      >
        {initial}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-primary">
          {school?.name ?? (loading ? 'Loading school...' : 'School workspace')}
        </p>
        <SchoolStatusBadge school={school} loading={loading} className="mt-1.5" />
      </div>
    </div>
  );
}

function SchoolNavLinks({
  items,
  pathname,
  onNavigate,
}: {
  items: SchoolNavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const isActive = item.active(pathname);
        const Icon = item.icon;

        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative flex min-h-14 items-center gap-3 rounded-card px-3 py-2.5 transition-colors',
                isActive
                  ? 'bg-primary text-ink-inverse shadow-[0_8px_20px_rgb(18_59_102/0.18)]'
                  : 'text-ink hover:bg-primary-soft/70',
              )}
              onClick={onNavigate}
            >
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-3 -left-3 w-1 rounded-r-full bg-accent"
                />
              ) : null}
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-control transition-colors',
                  isActive
                    ? 'bg-white/14 text-ink-inverse'
                    : 'bg-primary-soft text-primary group-hover:bg-surface',
                )}
              >
                <Icon aria-hidden="true" className="size-[1.15rem]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{item.label}</span>
                <span
                  className={cn(
                    'mt-0.5 block text-xs',
                    isActive ? 'text-ink-inverse/75' : 'text-ink-muted',
                  )}
                >
                  {item.description}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function SchoolShell({
  children,
  pathname,
  email,
  whatsappVerified,
  school,
  schoolLoading,
  navMode,
  signingOut,
  onSignOut,
}: {
  children: ReactNode;
  pathname: string;
  email: string;
  whatsappVerified: boolean;
  school: SchoolSummary | undefined;
  schoolLoading: boolean;
  navMode: SchoolNavMode;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useMemo(() => closeRef, []);
  const items = navItemsFor(navMode);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) {
      return;
    }

    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches) {
        setNavOpen(false);
      }
    };

    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);

    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [navOpen]);

  return (
    <div className="school-app school-ambient flex min-h-dvh bg-canvas">
      <a
        href="#school-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink-inverse"
      >
        Skip to main content
      </a>

      <aside className="school-sidebar sticky top-0 z-40 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-white/70 lg:flex">
        <div className="px-5 pb-5 pt-5">
          <Logo href="/school" />
          <p className="mt-1 pl-0.5 text-xs font-medium text-ink-muted">School workspace</p>
        </div>

        <div className="mx-4 rounded-card border border-white/80 bg-surface/80 p-3.5 shadow-[0_8px_24px_rgb(15_23_42/0.05)]">
          <SchoolIdentity school={school} loading={schoolLoading} />
        </div>

        <nav aria-label="School navigation" className="mt-6 min-h-0 flex-1 overflow-y-auto px-3">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Workspace
          </p>
          <SchoolNavLinks items={items} pathname={pathname} />
        </nav>

        <div className="space-y-2 border-t border-white/80 px-5 py-4">
          <p className="break-all text-xs text-ink-muted">{email}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link
              href="/auth/change-password"
              className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <KeyRound aria-hidden="true" className="size-3.5" />
              Change password
            </Link>
            {whatsappVerified ? null : (
              <Link
                href="/auth/verify-mobile"
                className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Smartphone aria-hidden="true" className="size-3.5" />
                Verify mobile
              </Link>
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="school-topbar sticky top-0 z-30 border-b">
          <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              className="size-11 min-h-11 shrink-0 rounded-full px-0 lg:hidden"
              onClick={() => setNavOpen(true)}
            >
              <Menu aria-hidden="true" className="size-5" />
            </Button>

            <Logo href="/school" className="shrink-0 lg:hidden" />

            <div className="min-w-0 flex-1">
              <p className="hidden truncate text-sm font-semibold text-primary sm:block lg:text-base">
                {school?.name ?? (schoolLoading ? 'Loading school...' : 'School workspace')}
              </p>
            </div>

            <NotificationBellLink role="school" href="/school/notifications" />
            <SchoolAccountMenu
              email={email}
              whatsappVerified={whatsappVerified}
              signingOut={signingOut}
              onSignOut={onSignOut}
            />
          </div>
        </header>

        <main
          id="school-main-content"
          className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16 lg:pt-10"
        >
          {children}
        </main>

        <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 pb-8 text-xs text-ink-muted sm:px-6 lg:px-8">
          <span>RBMTutorHire · School workspace</span>
          <nav aria-label="Account links" className="flex flex-wrap items-center gap-4">
            <Link className="underline" href="/auth/change-password">
              Change password
            </Link>
            {whatsappVerified ? null : (
              <Link className="underline" href="/auth/verify-mobile">
                Verify mobile
              </Link>
            )}
          </nav>
        </footer>
      </div>

      <Dialog open={navOpen} onOpenChange={setNavOpen}>
        <DialogContent
          showCloseButton={false}
          initialFocus={initialFocus}
          className="left-0 top-0 h-dvh max-h-dvh w-[20rem] max-w-[calc(100vw-3rem)] translate-x-0 translate-y-0 gap-0 rounded-none border-y-0 border-l-0 p-0 sm:max-w-[20rem]"
        >
          <DialogTitle className="sr-only">School navigation</DialogTitle>
          <DialogDescription className="sr-only">
            Move between school workspace sections and manage your account.
          </DialogDescription>

          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 pb-4 pt-5">
            <div className="min-w-0 flex-1 space-y-4">
              <Logo href="/school" onClick={() => setNavOpen(false)} />
              <SchoolIdentity school={school} loading={schoolLoading} compact />
            </div>
            <DialogClose
              ref={closeRef}
              aria-label="Close navigation"
              className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden="true" className="size-5" />
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <nav aria-label="School navigation" className="p-3">
              <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Workspace
              </p>
              <SchoolNavLinks
                items={items}
                pathname={pathname}
                onNavigate={() => setNavOpen(false)}
              />
            </nav>

            <div className="space-y-2 border-t border-line px-5 py-4">
              <p className="text-xs font-medium text-ink-muted">Signed in as</p>
              <p className="break-all text-sm font-semibold text-ink">{email}</p>
              <div className="grid gap-1 pt-1">
                <Link
                  href="/auth/change-password"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
                  onClick={() => setNavOpen(false)}
                >
                  <KeyRound aria-hidden="true" className="size-4" />
                  Change password
                </Link>
                {whatsappVerified ? null : (
                  <Link
                    href="/auth/verify-mobile"
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
                    onClick={() => setNavOpen(false)}
                  >
                    <Smartphone aria-hidden="true" className="size-4" />
                    Verify mobile
                  </Link>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              loading={signingOut}
              leadingIcon={<LogOut aria-hidden="true" className="size-4" />}
              onClick={() => void onSignOut()}
            >
              Sign out
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
